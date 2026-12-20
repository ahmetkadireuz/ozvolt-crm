import { NextRequest, NextResponse } from 'next/server'
import { sql, berekenTotalen, formatEuro } from '@/lib/db'
import { requireSession } from '@/lib/session'
import { sendMail, offerteMailHtml } from '@/lib/mail'
import crypto from 'crypto'
import { offerteMailBetaalUrl } from '@/lib/offerte-betalen'
import { haalKlantBlok } from '@/lib/klant-gegevens'
import { werkProjectstatusBijVeilig } from '@/lib/projectstatus'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const { id } = await params
  const offerteId = parseInt(id)

  const rows = await sql`
    SELECT o.*, kt.naam AS klant_naam, kt.email AS klant_email
    FROM offertes o JOIN klanten kt ON kt.id = o.klant_id
    WHERE o.id = ${offerteId}
  `
  const offerte = rows[0]
  if (!offerte) return NextResponse.json({ error: 'Niet gevonden' }, { status: 404 })
  if (offerte.is_demo) return NextResponse.json({ error: 'Demo-offerte: deze wordt nooit verstuurd' }, { status: 400 })
  if (offerte.status === 'vervangen') return NextResponse.json({ error: 'Deze offerte is vervangen door een nieuwere versie; verstuur de nieuwe versie.' }, { status: 409 })
  if (!offerte.klant_email) return NextResponse.json({ error: 'Klant heeft geen e-mailadres' }, { status: 400 })

  const token = offerte.accept_token || crypto.randomBytes(32).toString('hex')
  const siteUrl = process.env.SITE_URL ?? 'https://portaal.ozvoltelektro.nl'
  const acceptUrl = `${siteUrl}/offerte/${token}`

  await sql`UPDATE offertes SET accept_token = ${token}, sent_at = NOW(), status = 'gestuurd', bijgewerkt_op = NOW() WHERE id = ${offerteId}`
  await werkProjectstatusBijVeilig(offerte.klus_id)

  // Optioneel werkafspraken meesturen
  const body = await req.json().catch(() => ({}))
  const inclAfspraak = !!body.inclAfspraak
  const afspraakId = body.afspraakId ? parseInt(String(body.afspraakId)) : null

  let werkafspraakUrl: string | undefined
  let werkafspraakNr: string | undefined
  if (inclAfspraak && afspraakId) {
    const aRows = await sql`SELECT afspraaknummer, accept_token FROM werkafspraken WHERE id = ${afspraakId} AND offerte_id = ${offerteId}`
    if (aRows[0]?.accept_token) {
      werkafspraakUrl = `${siteUrl}/werkafspraak/${aRows[0].accept_token}`
      werkafspraakNr = `OZWA-${String(aRows[0].afspraaknummer).padStart(4,'0')}`
      await sql`UPDATE werkafspraken SET sent_at = NOW(), status = 'gestuurd', bijgewerkt_op = NOW() WHERE id = ${afspraakId}`
    }
  }

  try {
    const regels = Array.isArray(offerte.regels) ? offerte.regels : []
    const { berekenTotalen, formatEuro } = await import('@/lib/utils')
    const totalen = berekenTotalen(regels, Number(offerte.korting_pct ?? 0), Number(offerte.btw_pct ?? 21))
    const offerteNr = `OZVT-${String(offerte.offertenummer).padStart(4,'0')}`

    await sendMail({
      to: offerte.klant_email,
      subject: werkafspraakNr
        ? `Werkvoorstel ${offerteNr} + werkafspraken — Ozvolt Elektrotechniek`
        : `Uw werkvoorstel ${offerteNr} — Ozvolt Elektrotechniek`,
      html: offerteMailHtml({
        klantNaam: offerte.klant_naam,
        offerteNr,
        acceptUrl,
        // Tikkie van de factuur (indien al verstuurd); Moneybird-link alleen als iDEAL aan staat
        betaalUrl: await offerteMailBetaalUrl(offerte),
        totaal: formatEuro(totalen.inclBtw),
        totaalExBtw: formatEuro(totalen.naTotaal),
        klantBlok: await haalKlantBlok(offerte.klant_id, offerte.klant_naam),
        werkafspraakUrl,
        werkafspraakNr,
      }),
    })
    return NextResponse.json({ ok: true })
  } catch (err: any) {
    console.error('[mail/offerte versturen]', err)
    const msg = err?.message ?? String(err)
    return NextResponse.json({ error: msg, detail: 'Controleer SMTP_HOST, SMTP_USER, SMTP_PASS env vars in Vercel' }, { status: 500 })
  }
}
