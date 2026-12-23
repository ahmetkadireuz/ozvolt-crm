import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { requireSession } from '@/lib/session'
import { leesBedrag, rondCenten } from '@/lib/bedrag'
import { leesJson, tekst, datum as leesDatum, MAX_OMSCHRIJVING } from '@/lib/validatie'
import { optioneelId, valideer } from '@/lib/invoer'

export async function POST(req: NextRequest) {
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })

  const body = await leesJson(req)
  if (!body.ok) return body.antwoord
  const v = valideer(() => ({
    datum: leesDatum(typeof body.data.datum === 'string' ? body.data.datum.slice(0, 10) : body.data.datum, { veld: 'Datum' }),
    categorie: tekst(body.data.categorie, { veld: 'Categorie', max: 50 }) || null,
    leverancier: tekst(body.data.leverancier, { veld: 'Leverancier', max: 200 }),
    omschrijving: tekst(body.data.omschrijving, { veld: 'Omschrijving', max: MAX_OMSCHRIJVING }),
    klant_id: optioneelId(body.data.klant_id, 'Klant'),
    klus_id: optioneelId(body.data.klus_id, 'Project'),
  }))
  if (!v.ok) return v.antwoord
  const { datum, categorie, leverancier, omschrijving, klant_id, klus_id } = v.data
  const bedragInvoer = body.data.bedrag
  const gelezen = leesBedrag(bedragInvoer, { naam: 'Bedrag' })
  if (!gelezen.ok) return NextResponse.json({ error: gelezen.fout }, { status: 400 })
  if (!omschrijving || gelezen.leeg || gelezen.waarde <= 0) return NextResponse.json({ error: 'Verplichte velden ontbreken (omschrijving en een bedrag groter dan € 0)' }, { status: 400 })
  const bedrag = rondCenten(gelezen.waarde)

  const rows = await sql`
    INSERT INTO kosten (datum, categorie, leverancier, omschrijving, bedrag, klant_id, klus_id)
    VALUES (${datum}, ${categorie}, ${leverancier || null}, ${omschrijving}, ${bedrag}, ${klant_id || null}, ${klus_id || null})
    RETURNING *
  `
  return NextResponse.json({ kost: rows[0] })
}
