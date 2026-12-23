import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { gelijkGeheim } from '@/lib/validatie'
import { ensureFactuurKolommen, logFactuur } from '@/lib/facturen'
import { mbLijst } from '@/lib/moneybird'
import { moneybirdAan, syncNaarMoneybird, betalingNaarMoneybird } from '@/lib/moneybird-sync'
import { naBetaling } from '@/lib/factuur-definitief'
import { meldFactuurBetaald } from '@/lib/betaal-melding'
import { voerBoekhoudControleUit } from '@/lib/boekhouding-controle'
import { meld } from '@/lib/melding'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * Nachtelijke Moneybird-sync (Vercel Cron, 02:17 UTC):
 * 1. Definitieve facturen die nog niet in Moneybird staan opnieuw proberen (fout = melding).
 * 2. Betalingen (Tikkie, Rabo, handmatig, terugbetaling) op de tussenrekening per bron registreren,
 *    en facturen die met een creditnota verrekend zijn ook in Moneybird verrekenen.
 * 3. Betaalstatus uit Moneybird terughalen (betaald via de bank) en in het CRM zetten.
 * 4. Controle CRM ↔ Moneybird bewaren voor de dashboardkaart "Boekhouding sluit niet aan".
 * Alleen facturen vanaf MONEYBIRD_SYNC_VANAF (standaard 2026-01-01); test/demo/concept/vervallen nooit.
 */
export async function GET(req: NextRequest) {
  // Zonder CRON_SECRET altijd 401; vergelijking in constante tijd (gelijkGeheim)
  const secret = process.env.CRON_SECRET?.trim()
  const bearer = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim()
  const token = bearer || req.nextUrl.searchParams.get('token')
  if (!secret || !gelijkGeheim(token, secret)) {
    return NextResponse.json({ error: 'Niet geautoriseerd' }, { status: 401 })
  }
  if (!moneybirdAan()) return NextResponse.json({ ok: true, resultaten: ['moneybird niet gekoppeld'] })

  await ensureFactuurKolommen()
  const vanaf = /^\d{4}-\d{2}-\d{2}$/.test(process.env.MONEYBIRD_SYNC_VANAF ?? '') ? process.env.MONEYBIRD_SYNC_VANAF! : '2026-01-01'
  const resultaten: string[] = []
  const fouten: string[] = []

  // 1. Niet gesynchroniseerd (onbetaald én betaald: een betaalde factuur moet er ook in, met betaling)
  const teSyncen = await sql`
    SELECT f.id, f.factuurnummer FROM facturen f JOIN klanten k ON k.id = f.klant_id
    WHERE f.moneybird_id IS NULL AND NOT f.is_demo AND NOT COALESCE(k.is_demo, FALSE)
      AND f.factuurnummer IS NOT NULL AND f.factuurnummer !~ '^(TEST|DEMO)-'
      AND f.status NOT IN ('concept', 'vervallen')
      AND f.factuurdatum >= ${vanaf}::date
    ORDER BY (f.soort = 'credit'), f.factuurdatum, f.id
    LIMIT 25
  `
  for (const f of teSyncen) {
    const r = await syncNaarMoneybird(f.id)
    if (r.synced) resultaten.push(`moneybird_sync: ${f.factuurnummer}`)
    else if (r.error) fouten.push(`${f.factuurnummer}: ${r.error}`)
  }

  // 2. Betalingen naar Moneybird
  const betalingen = await sql`
    SELECT f.id, f.factuurnummer FROM facturen f
    WHERE f.status = 'betaald' AND f.moneybird_betaling_op IS NULL AND f.moneybird_id IS NOT NULL
      AND NOT f.is_demo AND COALESCE(f.betaald_via, '') <> 'moneybird'
      AND NOT (f.soort = 'credit' AND f.betaald_via = 'creditnota')
      -- Overgeslagen wegens ontbrekende tussenrekening: één keer per week opnieuw kijken
      AND NOT EXISTS (
        SELECT 1 FROM factuur_log l WHERE l.factuur_id = f.id AND l.actie = 'moneybird_betaling_overgeslagen'
          AND l.tijdstip > NOW() - INTERVAL '7 days'
      )
      AND f.factuurdatum >= ${vanaf}::date
    ORDER BY f.factuurdatum, f.id
    LIMIT 25
  `
  for (const f of betalingen) {
    const r = await betalingNaarMoneybird(f.id)
    if (r.startsWith('betaling geregistreerd') || r.startsWith('verrekend')) resultaten.push(`moneybird_betaling: ${f.factuurnummer} (${r})`)
    else if (r.startsWith('fout')) fouten.push(`${f.factuurnummer} (betaling): ${r}`)
  }

  // 3. Betaalstatus terughalen: open in het CRM, betaald in Moneybird
  try {
    const open = await sql`
      SELECT id, factuurnummer, moneybird_id, status FROM facturen
      WHERE moneybird_id IS NOT NULL AND status IN ('verstuurd', 'te_laat', 'terug_te_betalen') AND NOT is_demo
    `
    if (open.length > 0) {
      const jaar = new Date().getFullYear()
      const betaald = new Map<string, any>()
      for (const j of [jaar - 1, jaar]) {
        for (const m of await mbLijst<any>(`/sales_invoices?filter=state:paid,period:${j}0101..${j}1231`, 10)) betaald.set(String(m.id), m)
      }
      for (const f of open) {
        const m = betaald.get(String(f.moneybird_id))
        if (!m) continue
        const r = await sql`UPDATE facturen SET status = 'betaald', bijgewerkt_op = NOW() WHERE id = ${f.id} AND status IN ('verstuurd', 'te_laat', 'terug_te_betalen') RETURNING id`
        if (!r[0]) continue
        await logFactuur(f.id, 'status', { oud: f.status, nieuw: 'betaald', reden: 'betaald in Moneybird (nachtelijke sync)' })
        await naBetaling(f.id, 'moneybird', m.paid_at ?? null)
        await meldFactuurBetaald(f.id, 'overschrijving', { titel: 'Factuur betaald (Moneybird)', bericht: `Factuur ${f.factuurnummer} is in Moneybird betaald en bijgewerkt in het CRM.` })
        resultaten.push(`betaald_uit_moneybird: ${f.factuurnummer}`)
      }
    }
  } catch (err) {
    fouten.push(`betaalstatus ophalen: ${err instanceof Error ? err.message : String(err)}`)
  }

  // 4. Controle bewaren voor het dashboard
  const controle = await voerBoekhoudControleUit()
  if (controle.fout) fouten.push(`controle: ${controle.fout}`)
  else resultaten.push(`controle: ${controle.verschillen} verschil(len)`)

  if (fouten.length > 0) {
    await meld({
      type: 'moneybird_sync_fout',
      titel: `Moneybird-sync: ${fouten.length} ${fouten.length === 1 ? 'probleem' : 'problemen'}`,
      bericht: fouten.slice(0, 8).join(' · ').slice(0, 900),
      link: '/',
      push: false,
    })
  }

  return NextResponse.json({ ok: true, resultaten, fouten })
}
