import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { requireSession } from '@/lib/session'
import { leesBedrag, rondCenten } from '@/lib/bedrag'

export async function POST(req: NextRequest) {
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })

  const { datum, categorie, leverancier, omschrijving, bedrag: bedragInvoer, klant_id, klus_id } = await req.json()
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
