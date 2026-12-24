import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { sendMail, werkafspraakBevestigingMailHtml } from '@/lib/mail'
import { formatDatumLang } from '@/lib/tijd'
import { leesJson, tekst, email as valideerEmail, validatieAntwoord } from '@/lib/validatie'

// accept_token is 32 willekeurige bytes als hex: alleen dat formaat opzoeken
const TOKEN_RE = /^[a-f0-9]{32,128}$/i

export async function POST(req: NextRequest) {
  const gelezen = await leesJson(req, { maxBytes: 10_000 })
  if (!gelezen.ok) return gelezen.antwoord
  const token = gelezen.data.token
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) {
    return NextResponse.json({ error: 'Niet gevonden' }, { status: 404 })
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
    SELECT w.*, k.naam AS klant_naam, k.email AS klant_email
    FROM werkafspraken w JOIN klanten k ON k.id = w.klant_id
    WHERE w.accept_token = ${token}
  `
  const w = rows[0]
  if (!w) return NextResponse.json({ error: 'Niet gevonden' }, { status: 404 })
  if (w.accepted_at) return NextResponse.json({ error: 'Al bevestigd' }, { status: 409 })

  const ip = (req.headers.get('x-forwarded-for') ?? '').slice(0, 200)
  // Alleen als er nog niet bevestigd is (twee gelijktijdige klikken → één bevestiging en één mail)
  const bevestigd = await sql`
    UPDATE werkafspraken SET
      status = 'geaccepteerd',
      accepted_at = NOW(),
      accepted_name = ${naam},
      accepted_email = ${email},
      accepted_ip = ${ip},
      bijgewerkt_op = NOW()
    WHERE accept_token = ${token} AND accepted_at IS NULL
    RETURNING id
  `
  if (!bevestigd[0]) return NextResponse.json({ error: 'Al bevestigd' }, { status: 409 })

  // Bevestigingsmail naar klant
  const klantEmail = email || w.klant_email
  if (klantEmail) {
    try {
      const afspraken = Array.isArray(w.afspraken) ? w.afspraken : []
      const afspraakNr = `OZWA-${String(w.afspraaknummer).padStart(4, '0')}`
      const datum = w.datum
        ? formatDatumLang(w.datum)
        : undefined

      await sendMail({
        to: klantEmail,
        subject: `Werkafspraken ${afspraakNr} bevestigd — Ozvolt Elektrotechniek`,
        html: werkafspraakBevestigingMailHtml({
          klantNaam: w.klant_naam,
          afspraakNr,
          afspraken,
          datum,
        }),
      })
    } catch (err) {
      console.error('[werkafspraak bevestiging mail]', err)
    }
  }

  return NextResponse.json({ ok: true })
}
