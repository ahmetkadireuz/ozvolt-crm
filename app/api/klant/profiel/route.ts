import { NextRequest, NextResponse } from 'next/server'
import { getKlantSessie } from '@/lib/klant-sessie'
import { sql } from '@/lib/db'
import { ensureKlantKolommen } from '@/lib/klant-gegevens'
import { normPostcode, samengesteldeLocatie } from '@/lib/klant-zakelijk'
import { leesJson, tekstOfNull, email as valideerEmail, telefoon as valideerTelefoon, validatieAntwoord } from '@/lib/validatie'

export async function PUT(req: NextRequest) {
  // Alleen de klant van deze sessie: het id komt nooit uit de body
  const klantId = await getKlantSessie()
  if (!klantId) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })

  const gelezen = await leesJson(req, { maxBytes: 20_000 })
  if (!gelezen.ok) return gelezen.antwoord
  const body = gelezen.data

  try {
    const naam = tekstOfNull(body.naam, { veld: 'Naam', max: 255, verplicht: true })
    const email = valideerEmail(body.email, { veld: 'E-mailadres' }) || null
    const telefoon = valideerTelefoon(body.telefoon, { veld: 'Telefoonnummer' }) || null

    // Losse adresvelden (nieuw formulier) zijn leidend; `locatie` wordt eruit samengesteld
    const heeftLosAdres = 'adres' in body || 'postcode' in body || 'plaats' in body
    const adres = tekstOfNull(body.adres, { veld: 'Adres', max: 255 })
    const postcode = tekstOfNull(normPostcode(tekstOfNull(body.postcode, { veld: 'Postcode', max: 10 })), { veld: 'Postcode', max: 10 })
    const plaats = tekstOfNull(body.plaats, { veld: 'Plaats', max: 100 })
    const locatie = heeftLosAdres
      ? tekstOfNull(samengesteldeLocatie({ adres, postcode, plaats }), { veld: 'Adres', max: 255 })
      : tekstOfNull(body.locatie, { veld: 'Adres', max: 255 })
    // Contactpersoon alleen bij zakelijke klanten; KvK/btw past Ozvolt zelf aan
    const heeftContact = 'contactpersoon' in body
    const contactpersoon = tekstOfNull(body.contactpersoon, { veld: 'Contactpersoon', max: 255 })

    await ensureKlantKolommen()
    await sql`
      UPDATE klanten
      SET naam = ${naam},
          email = ${email},
          telefoon = ${telefoon},
          locatie = ${locatie},
          adres = CASE WHEN ${heeftLosAdres} THEN ${adres} ELSE adres END,
          postcode = CASE WHEN ${heeftLosAdres} THEN ${postcode} ELSE postcode END,
          plaats = CASE WHEN ${heeftLosAdres} THEN ${plaats} ELSE plaats END,
          contactpersoon = CASE WHEN ${heeftContact} AND type = 'Zakelijk' THEN ${contactpersoon} ELSE contactpersoon END
      WHERE id = ${klantId}
    `
    return NextResponse.json({ ok: true })
  } catch (err) {
    // ValidatieFout → 400 met veldmelding; al het andere → generieke 500 (details alleen in de log)
    return validatieAntwoord(err)
  }
}
