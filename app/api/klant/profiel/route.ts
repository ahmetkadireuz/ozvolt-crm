import { NextRequest, NextResponse } from 'next/server'
import { getKlantSessie } from '@/lib/klant-sessie'
import { sql } from '@/lib/db'
import { ensureKlantKolommen } from '@/lib/klant-gegevens'
import { normPostcode, samengesteldeLocatie } from '@/lib/klant-zakelijk'

export async function PUT(req: NextRequest) {
  const klantId = await getKlantSessie()
  if (!klantId) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })

  const body = await req.json().catch(() => ({}))
  const tekst = (v: unknown, max: number) => {
    const s = String(v ?? '').trim()
    return s ? s.slice(0, max) : null
  }
  const naam = tekst(body.naam, 255)
  const email = tekst(body.email, 255)

  // Basis validatie
  if (!naam) return NextResponse.json({ error: 'Naam is verplicht' }, { status: 400 })
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: 'Ongeldig e-mailadres' }, { status: 400 })
  }

  // Losse adresvelden (nieuw formulier) zijn leidend; `locatie` wordt eruit samengesteld
  const heeftLosAdres = 'adres' in body || 'postcode' in body || 'plaats' in body
  const adres = tekst(body.adres, 255)
  const postcode = tekst(normPostcode(body.postcode), 10)
  const plaats = tekst(body.plaats, 100)
  const locatie = heeftLosAdres ? tekst(samengesteldeLocatie({ adres, postcode, plaats }), 255) : tekst(body.locatie, 255)
  // Contactpersoon alleen bij zakelijke klanten; KvK/btw past Ozvolt zelf aan
  const heeftContact = 'contactpersoon' in body

  await ensureKlantKolommen()
  await sql`
    UPDATE klanten
    SET naam = ${naam},
        email = ${email},
        telefoon = ${tekst(body.telefoon, 50)},
        locatie = ${locatie},
        adres = CASE WHEN ${heeftLosAdres} THEN ${adres} ELSE adres END,
        postcode = CASE WHEN ${heeftLosAdres} THEN ${postcode} ELSE postcode END,
        plaats = CASE WHEN ${heeftLosAdres} THEN ${plaats} ELSE plaats END,
        contactpersoon = CASE WHEN ${heeftContact} AND type = 'Zakelijk' THEN ${tekst(body.contactpersoon, 255)} ELSE contactpersoon END
    WHERE id = ${klantId}
  `

  return NextResponse.json({ ok: true })
}
