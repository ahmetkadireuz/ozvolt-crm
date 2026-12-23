import { NextRequest, NextResponse } from 'next/server'
import { legLaadpaalVast } from '@/lib/laadpaal-server'
import { sql, berekenTotalen, formatEuro } from '@/lib/db'
import { meld } from '@/lib/melding'
import { sendMail, offerteBevestigingMailHtml } from '@/lib/mail'
import { werkProjectstatusBijVoorOfferte } from '@/lib/projectstatus'
import { offerteBetaling } from '@/lib/offerte-betalen'
import { leesJson, tekst, email as valideerEmail, validatieAntwoord } from '@/lib/validatie'

// accept_token is 32 (of bij demo 24) willekeurige bytes als hex: alleen dat formaat opzoeken
const TOKEN_RE = /^[a-f0-9]{32,128}$/i

export async function POST(req: NextRequest) {
  const gelezen = await leesJson(req, { maxBytes: 10_000 })
  if (!gelezen.ok) return gelezen.antwoord
  const token = gelezen.data.token
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) {
    return NextResponse.json({ error: 'Offerte niet gevonden' }, { status: 404 })
  }
  let naam: string
  let email: string | null
  try {
    naam = tekst(gelezen.data.naam, { veld: 'Naam', max: 160, verplicht: true })
    email = valideerEmail(gelezen.data.email, { veld: 'E-mailadres' }) || null
  } catch (err) {
    return validatieAntwoord(err)
  }

  const rows = await sql`
    SELECT o.id, o.status, o.accepted_at, o.klant_id, o.offertenummer, o.regels, o.korting_pct, o.btw_pct, o.accept_token,
           o.betaling_50_50, o.betaal_url, o.betaal_url_2, o.datum,
           COALESCE((to_jsonb(o) ->> 'is_demo')::boolean, false) OR COALESCE((to_jsonb(k) ->> 'is_demo')::boolean, false) AS is_demo,
           k.naam AS klant_naam, k.email AS klant_email, k.telefoon AS klant_telefoon, k.type AS klant_type
    FROM offertes o JOIN klanten k ON k.id = o.klant_id
    WHERE o.accept_token = ${token}
  `
  const offerte = rows[0]
  if (!offerte) return NextResponse.json({ error: 'Offerte niet gevonden' }, { status: 404 })
  if (offerte.accepted_at) return NextResponse.json({ error: 'Al geaccepteerd' }, { status: 409 })
  if (offerte.status === 'vervangen') {
    return NextResponse.json({ error: 'Deze offerte is vervangen door een nieuwere versie en kan niet meer worden getekend — neem contact op met Ozvolt' }, { status: 409 })
  }
  if (offerte.status !== 'gestuurd') {
    return NextResponse.json({ error: 'Deze offerte kan niet (meer) worden geaccepteerd — neem contact op met Ozvolt' }, { status: 409 })
  }

  const ip = (req.headers.get('x-forwarded-for') ?? req.headers.get('x-real-ip') ?? '').slice(0, 200)

  const getekend = await sql`
    UPDATE offertes SET
      status = 'geaccepteerd',
      accepted_at = NOW(),
      accepted_name = ${naam},
      accepted_email = ${email},
      accepted_ip = ${ip},
      bijgewerkt_op = NOW()
    WHERE accept_token = ${token} AND status = 'gestuurd' AND accepted_at IS NULL
    RETURNING id
  `
  if (!getekend[0]) {
    return NextResponse.json({ error: 'Deze offerte kan niet (meer) worden geaccepteerd — neem contact op met Ozvolt' }, { status: 409 })
  }
  // Laadpaal: de getoonde productgegevens vastleggen, zodat de getekende offerte niet meer verandert
  await legLaadpaalVast(Number(getekend[0].id))
  // Akkoord: project naar 'gepland' (alleen vooruit)
  await werkProjectstatusBijVoorOfferte(Number(getekend[0].id))

  const regels = Array.isArray(offerte.regels) ? offerte.regels : JSON.parse(offerte.regels ?? '[]')
  const totalen = berekenTotalen(regels, Number(offerte.korting_pct ?? 0), Number(offerte.btw_pct ?? 21))
  const offerteNr = `OZVT-${String(offerte.offertenummer).padStart(4, '0')}`
  const siteUrl = process.env.SITE_URL ?? 'https://portaal.ozvoltelektro.nl'

  // Notificatie (belletje) + push naar de telefoon; push nooit bij demo
  await meld({
    type: 'offerte_geaccepteerd',
    titel: `✅ ${offerte.klant_naam} heeft offerte ${offerteNr} geaccepteerd`,
    bericht: `Ondertekend door: ${naam}${email ? ` (${email})` : ''}`,
    link: `/offertes/${offerte.id}`,
    push: offerte.is_demo ? false : 'offerte_geaccepteerd',
    pushTitel: '✅ Offerte geaccepteerd',
    pushBericht: `${offerteNr} · ${offerte.klant_naam} · ${formatEuro(totalen.inclBtw)}`,
  })

  // Betaalknoppen: Tikkie van de factuur bij deze offerte (token is hierboven gecontroleerd).
  // Bestaat er nog geen verstuurde factuur, dan ziet de klant "U ontvangt de factuur binnenkort".
  const betaling = await offerteBetaling(offerte).catch(err => {
    console.error('[accepteren betaling]', err)
    return null
  })

  // Stuur bevestigingsemail naar Ozvolt
  try {
    const notifEmail = process.env.NOTIF_EMAIL ?? 'financien@ozvoltelektro.nl'
    const crmUrl = `${siteUrl}/offertes/${offerte.id}`
    await sendMail({
      to: notifEmail,
      subject: `✅ ${offerte.klant_naam} heeft offerte ${offerteNr} getekend!`,
      html: offerteBevestigingMailHtml({
        klantNaam: offerte.klant_naam,
        offerteNr,
        acceptedName: naam,
        acceptUrl: crmUrl,
        totaal: formatEuro(totalen.inclBtw),
      }),
    })
  } catch (err) {
    console.error('[bevestiging mail]', err)
  }

  return NextResponse.json({
    ok: true,
    betaling,
  })
}

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('token')
  if (!token) return NextResponse.json({ error: 'Geen token' }, { status: 400 })
  if (!TOKEN_RE.test(token)) return NextResponse.json({ error: 'Niet gevonden' }, { status: 404 })

  // Alleen de velden die hieronder worden teruggegeven (geen o.*: interne velden blijven op de server)
  const rows = await sql`
    SELECT o.id, o.offertenummer, o.status, o.datum, o.accepted_at, o.accepted_name,
           k.naam AS klant_naam, k.email AS klant_email
    FROM offertes o JOIN klanten k ON k.id = o.klant_id
    WHERE o.accept_token = ${token}
  `
  const o = rows[0]
  if (!o) return NextResponse.json({ error: 'Niet gevonden' }, { status: 404 })

  return NextResponse.json({
    id: o.id,
    offertenummer: o.offertenummer,
    status: o.status,
    datum: o.datum,
    klant_naam: o.klant_naam,
    klant_email: o.klant_email,
    accepted_at: o.accepted_at,
    accepted_name: o.accepted_name,
  })
}
