import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { requireSession } from '@/lib/session'
import { ensureKlantKolommen } from '@/lib/klant-gegevens'
import { btwGeldig, kvkGeldig, normBtw, normKvk, normPostcode, samengesteldeLocatie } from '@/lib/klant-zakelijk'

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const { id } = await params
  const klantId = parseInt(id)
  if (isNaN(klantId)) return NextResponse.json({ error: 'Ongeldige klant' }, { status: 400 })

  let body: any
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Ongeldige gegevens' }, { status: 400 }) }

  const tekst = (v: unknown, max: number) => {
    const s = String(v ?? '').trim()
    return s ? s.slice(0, max) : null
  }
  const naam = tekst(body.naam, 255)
  if (!naam) return NextResponse.json({ error: 'Naam is verplicht' }, { status: 400 })
  const type = body.type === 'Zakelijk' ? 'Zakelijk' : 'Particulier'

  // Adres: losse velden zijn leidend; `locatie` wordt eruit samengesteld (blijft overal gebruikt).
  // Stuurt een oudere client alleen `locatie` mee, dan blijft dat gewoon werken.
  const adres = tekst(body.adres, 255)
  const postcode = tekst(normPostcode(body.postcode), 10)
  const plaats = tekst(body.plaats, 100)
  const heeftLosAdres = 'adres' in body || 'postcode' in body || 'plaats' in body
  const locatie = heeftLosAdres ? tekst(samengesteldeLocatie({ adres, postcode, plaats }), 255) : tekst(body.locatie, 255)

  // Zakelijke velden. Bij Particulier blijven ze bewaard (niet weggooien), maar worden ze niet getoond.
  const kvk = normKvk(body.kvk_nummer) || null
  if (type === 'Zakelijk' && kvk && !kvkGeldig(kvk)) {
    return NextResponse.json({ error: 'KvK-nummer moet uit 8 cijfers bestaan' }, { status: 400 })
  }
  const btw = tekst(normBtw(body.btw_nummer), 20)
  const contactpersoon = tekst(body.contactpersoon, 255)

  try {
    await ensureKlantKolommen()
    const rows = await sql`
      UPDATE klanten SET
        naam = ${naam},
        email = ${tekst(body.email, 255)},
        telefoon = ${tekst(body.telefoon, 50)},
        locatie = ${locatie},
        type = ${type},
        status_notitie = ${tekst(body.status_notitie, 5000)},
        adres = CASE WHEN ${heeftLosAdres} THEN ${adres} ELSE adres END,
        postcode = CASE WHEN ${heeftLosAdres} THEN ${postcode} ELSE postcode END,
        plaats = CASE WHEN ${heeftLosAdres} THEN ${plaats} ELSE plaats END,
        kvk_nummer = CASE WHEN ${'kvk_nummer' in body} THEN ${kvk} ELSE kvk_nummer END,
        btw_nummer = CASE WHEN ${'btw_nummer' in body} THEN ${btw} ELSE btw_nummer END,
        contactpersoon = CASE WHEN ${'contactpersoon' in body} THEN ${contactpersoon} ELSE contactpersoon END
      WHERE id = ${klantId}
      RETURNING id
    `
    if (!rows.length) return NextResponse.json({ error: 'Klant niet gevonden' }, { status: 404 })
  } catch (err) {
    console.error('[klanten] wijzigen mislukt:', err)
    return NextResponse.json({ error: 'Opslaan mislukt, probeer het opnieuw' }, { status: 500 })
  }
  return NextResponse.json({ ok: true, waarschuwing: btw && !btwGeldig(btw) ? 'Btw-nummer heeft niet het gebruikelijke formaat (NL000000000B00)' : null })
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const { id } = await params
  await sql`DELETE FROM klanten WHERE id = ${parseInt(id)}`
  return NextResponse.json({ ok: true })
}
