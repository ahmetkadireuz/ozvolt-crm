import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { gelijkGeheim } from '@/lib/validatie'
import { haalAnalyses, haalRecenteDocumenten } from '@/lib/bonnen/data'
import { controleerOpenstaandeTikkies } from '@/lib/tikkie'
import { ensureFactuurKolommen } from '@/lib/facturen'
import { controleerOpenPogingen } from '@/lib/betaalpogingen'
import { ruimLoginTabellenOp } from '@/lib/login-beveiliging'

// Vercel Cron Job — dagelijks uitvoeren
// vercel.json: "0 7 * * *" (UTC) = 08:00 Nederlandse wintertijd, 09:00 zomertijd. Vercel-cron kent alleen UTC;
// datums in de queries hieronder rekenen in Europe/Amsterdam, dus de uitkomst klopt in beide gevallen.

export async function GET(req: NextRequest) {
  // Vercel Cron stuurt 'Authorization: Bearer <CRON_SECRET>'; ?token= blijft werken voor handmatig aanroepen
  // Zonder CRON_SECRET altijd 401; vergelijking in constante tijd (gelijkGeheim)
  const secret = process.env.CRON_SECRET?.trim()
  const bearer = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim()
  const token = bearer || req.nextUrl.searchParams.get('token')
  if (!secret || !gelijkGeheim(token, secret)) {
    return NextResponse.json({ error: 'Niet geautoriseerd' }, { status: 401 })
  }

  const resultaten: string[] = []

  // 0. Vangnet voor de Tikkie-webhook: openstaande Tikkies nalopen (vóór de te-laat-check)
  try {
    resultaten.push(...await controleerOpenstaandeTikkies())
  } catch (err) {
    console.error('[cron tikkie]', err instanceof Error ? err.message : err)
  }

  // 0b. Vangnet voor de Rabo-webhook: betaalpogingen zonder uitkomst (ouder dan 15 min) nagaan
  try {
    resultaten.push(...await controleerOpenPogingen())
  } catch (err) {
    console.error('[cron rabo]', err instanceof Error ? err.message : err)
  }

  // 0c. Inlogbeveiliging opruimen: rate-limit-pogingen ouder dan 1 dag, loginlog ouder dan 1 jaar
  try {
    const r = await ruimLoginTabellenOp()
    if (r.pogingen || r.log) resultaten.push(`login_opruimen: ${r.pogingen} pogingen, ${r.log} logregels`)
  } catch (err) {
    console.error('[cron login]', err instanceof Error ? err.message : err)
  }

  // 1. Facturen te laat (demo-facturen tellen niet mee)
  await ensureFactuurKolommen()
  const teLaat = await sql`
    SELECT f.id, f.factuurnummer, k.naam AS klant_naam
    FROM facturen f
    JOIN klanten k ON k.id = f.klant_id
    WHERE f.status = 'verstuurd' AND NOT f.is_demo
    AND f.factuurdatum + (f.betalingstermijn || ' days')::interval < NOW()
    AND NOT EXISTS (
      SELECT 1 FROM admin_notifications
      WHERE type = 'factuur_te_laat' AND link = '/facturen/' || f.id::text
      AND aangemaakt_op > NOW() - INTERVAL '7 days'
    )
  `
  for (const f of teLaat) {
    await sql`
      INSERT INTO admin_notifications (type, titel, bericht, link)
      VALUES ('factuur_te_laat', ${`Factuur ${f.factuurnummer} te laat`},
        ${`${f.klant_naam} heeft factuur ${f.factuurnummer} nog niet betaald.`},
        ${`/facturen/${f.id}`})
    `
    resultaten.push(`factuur_te_laat: ${f.factuurnummer}`)
  }

  // 2. Klussen stilstand (7+ dagen geen update)
  const stilstand = await sql`
    SELECT k.id, k.type_werk, kt.naam AS klant_naam
    FROM klussen k
    JOIN klanten kt ON kt.id = k.klant_id
    WHERE k.status NOT IN ('afgerond') AND NOT kt.is_demo
    AND k.bijgewerkt_op < NOW() - INTERVAL '7 days'
    AND NOT EXISTS (
      SELECT 1 FROM admin_notifications
      WHERE type = 'klus_stilstand' AND link = '/klussen/' || k.id::text
      AND aangemaakt_op > NOW() - INTERVAL '7 days'
    )
  `
  for (const k of stilstand) {
    await sql`
      INSERT INTO admin_notifications (type, titel, bericht, link)
      VALUES ('klus_stilstand', ${`Project staat 7 dagen stil`},
        ${`${k.klant_naam} — ${k.type_werk || 'Project'} heeft al 7 dagen geen update.`},
        ${`/klussen/${k.id}`})
    `
    resultaten.push(`klus_stilstand: ${k.id}`)
  }

  // 3. Offertes verlopen
  const verlopen = await sql`
    SELECT o.id, o.offertenummer, k.naam AS klant_naam
    FROM offertes o
    JOIN klanten k ON k.id = o.klant_id
    WHERE o.status = 'gestuurd'
    AND o.geldig_tot < (NOW() AT TIME ZONE 'Europe/Amsterdam')::date
    AND NOT EXISTS (
      SELECT 1 FROM admin_notifications
      WHERE type = 'offerte_verlopen' AND link = '/offertes/' || o.id::text
      AND aangemaakt_op > NOW() - INTERVAL '3 days'
    )
  `
  for (const o of verlopen) {
    await sql`
      INSERT INTO admin_notifications (type, titel, bericht, link)
      VALUES ('offerte_verlopen', ${`Offerte OZVT-${String(o.offertenummer).padStart(4,'0')} verlopen`},
        ${`${o.klant_naam} heeft offerte OZVT-${String(o.offertenummer).padStart(4,'0')} niet geaccepteerd voor de deadline.`},
        ${`/offertes/${o.id}`})
    `
    // Update offerte status naar verlopen
    await sql`UPDATE offertes SET status = 'verlopen' WHERE id = ${o.id}`
    resultaten.push(`offerte_verlopen: ${o.offertenummer}`)
  }

  // 4. Afspraken morgen
  const morgen = await sql`
    SELECT a.id, a.titel, k.naam AS klant_naam,
           to_char(a.datum_start AT TIME ZONE 'Europe/Amsterdam', 'HH24:MI') AS tijd
    FROM agenda_items a
    LEFT JOIN klanten k ON k.id = a.klant_id
    WHERE a.status = 'gepland'
    AND (a.datum_start AT TIME ZONE 'Europe/Amsterdam')::date = (NOW() AT TIME ZONE 'Europe/Amsterdam')::date + 1
    AND NOT EXISTS (
      SELECT 1 FROM admin_notifications
      WHERE type = 'afspraak_morgen' AND link = '/agenda'
      AND (aangemaakt_op AT TIME ZONE 'Europe/Amsterdam')::date = (NOW() AT TIME ZONE 'Europe/Amsterdam')::date
    )
  `
  for (const a of morgen) {
    await sql`
      INSERT INTO admin_notifications (type, titel, bericht, link)
      VALUES ('afspraak_morgen', ${`Afspraak morgen: ${a.titel}`},
        ${`Om ${a.tijd}${a.klant_naam ? ` met ${a.klant_naam}` : ''}. Zie de agenda voor details.`},
        '/agenda')
    `
    resultaten.push(`afspraak_morgen: ${a.titel}`)
  }

  // 5. Nieuwe bonnen/facturen in Moneybird die nog niet door de AI zijn gecontroleerd
  if (process.env.MONEYBIRD_API_TOKEN && process.env.MONEYBIRD_ADMIN_ID) {
    try {
      const [docs, analyses] = await Promise.all([haalRecenteDocumenten(1), haalAnalyses()])
      const nieuw = docs.filter((d: any) => !analyses.has(String(d.id))).length
      if (nieuw > 0) {
        const recent = await sql`
          SELECT 1 FROM admin_notifications
          WHERE type = 'bonnen_nieuw' AND aangemaakt_op > NOW() - INTERVAL '1 day'
        `
        if (!recent[0]) {
          await sql`
            INSERT INTO admin_notifications (type, titel, bericht, link)
            VALUES ('bonnen_nieuw', ${`${nieuw} ${nieuw === 1 ? 'nieuwe bon' : 'nieuwe bonnen'} te controleren`},
              'Laat de AI de boeking en categorie controleren voordat je ze in Moneybird afrondt.', '/bonnen')
          `
          resultaten.push(`bonnen_nieuw: ${nieuw}`)
        }
      }
    } catch (err) {
      console.error('[cron bonnen]', err)
    }
  }

  return NextResponse.json({ ok: true, resultaten })
}
