import { NextRequest, NextResponse } from 'next/server'
import { leesBedrag } from '@/lib/bedrag'
import { sql } from '@/lib/db'
import { requireSession } from '@/lib/session'
import { leesJson, tekst, getal, parseId, MAX_OMSCHRIJVING, ValidatieFout } from '@/lib/validatie'
import { valideer } from '@/lib/invoer'

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })

  const { id } = await params
  const itemId = parseId(id)
  if (!itemId) return NextResponse.json({ error: 'Ongeldig ID' }, { status: 400 })
  const gelezen = await leesJson(req)
  if (!gelezen.ok) return gelezen.antwoord
  const body = gelezen.data as Record<string, any>
  const v = valideer(() => {
    if (body.afgevinkt !== undefined && typeof body.afgevinkt !== 'boolean') throw new ValidatieFout('afgevinkt', 'afgevinkt is ongeldig')
    return {
      omschrijving: body.omschrijving !== undefined ? tekst(body.omschrijving, { veld: 'Omschrijving', max: MAX_OMSCHRIJVING, verplicht: true }) : undefined,
      artikelnummer: body.artikelnummer !== undefined ? tekst(body.artikelnummer, { veld: 'Artikelnummer', max: 100 }) : undefined,
      aantal: body.aantal !== undefined ? getal(body.aantal, { veld: 'Aantal', min: 0, max: 1_000_000 }) : undefined,
      eenheid: body.eenheid !== undefined ? tekst(body.eenheid, { veld: 'Eenheid', max: 50 }) : undefined,
      leverancier: body.leverancier !== undefined ? tekst(body.leverancier, { veld: 'Leverancier', max: 200 }) : undefined,
    }
  })
  if (!v.ok) return v.antwoord

  // Checkbox-only update
  if (typeof body.afgevinkt === 'boolean' && Object.keys(body).length === 1) {
    await sql`UPDATE inkoop_items SET afgevinkt = ${body.afgevinkt} WHERE id = ${itemId}`
    return NextResponse.json({ ok: true })
  }

  // Haal huidig item op en merge
  const rows = await sql`SELECT * FROM inkoop_items WHERE id = ${itemId}`
  if (!rows[0]) return NextResponse.json({ error: 'Niet gevonden' }, { status: 404 })
  const cur = rows[0]

  const omschrijving = v.data.omschrijving ?? cur.omschrijving
  const artikelnummer = v.data.artikelnummer !== undefined ? (v.data.artikelnummer || null) : cur.artikelnummer
  const aantal = v.data.aantal ?? cur.aantal
  const eenheid = v.data.eenheid || cur.eenheid
  const leverancier = v.data.leverancier !== undefined ? (v.data.leverancier || null) : cur.leverancier
  const prijsInvoer = body.prijs_ex_btw !== undefined ? leesBedrag(body.prijs_ex_btw, { naam: 'Prijs' }) : null
  if (prijsInvoer && !prijsInvoer.ok) return NextResponse.json({ error: prijsInvoer.fout }, { status: 400 })
  const prijs_ex_btw = prijsInvoer ? (prijsInvoer.leeg ? null : prijsInvoer.waarde) : cur.prijs_ex_btw
  const afgevinkt = body.afgevinkt ?? cur.afgevinkt

  await sql`
    UPDATE inkoop_items
    SET omschrijving = ${omschrijving}, artikelnummer = ${artikelnummer},
        aantal = ${aantal}, eenheid = ${eenheid}, leverancier = ${leverancier},
        prijs_ex_btw = ${prijs_ex_btw}, afgevinkt = ${afgevinkt}
    WHERE id = ${itemId}
  `
  return NextResponse.json({ ok: true })
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })

  const { id } = await params
  const itemId = parseId(id)
  if (!itemId) return NextResponse.json({ error: 'Ongeldig ID' }, { status: 400 })
  await sql`DELETE FROM inkoop_items WHERE id = ${itemId}`
  return NextResponse.json({ ok: true })
}
