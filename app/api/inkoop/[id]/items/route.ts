import { NextRequest, NextResponse } from 'next/server'
import { leesBedrag } from '@/lib/bedrag'
import { sql } from '@/lib/db'
import { requireSession } from '@/lib/session'

let _kolommenOk = false

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession()
    if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })

    const { id } = await params
    const body = await req.json()
    const { omschrijving, artikelnummer, aantal, eenheid, leverancier, prijs_ex_btw } = body

    const prijs = leesBedrag(prijs_ex_btw, { naam: 'Prijs' })
    if (!prijs.ok) return NextResponse.json({ error: prijs.fout }, { status: 400 })

    if (!omschrijving?.trim()) {
      return NextResponse.json({ error: 'Omschrijving is verplicht' }, { status: 400 })
    }

    // Zorg dat alle kolommen bestaan (één keer per serverinstantie, niet bij elk artikel)
    if (!_kolommenOk) {
      await sql`ALTER TABLE inkoop_items ADD COLUMN IF NOT EXISTS artikelnummer VARCHAR(100)`
      await sql`ALTER TABLE inkoop_items ADD COLUMN IF NOT EXISTS prijs_ex_btw NUMERIC`
      await sql`ALTER TABLE inkoop_items ADD COLUMN IF NOT EXISTS leverancier TEXT`
      _kolommenOk = true
    }

    const rows = await sql`
      INSERT INTO inkoop_items (lijst_id, omschrijving, artikelnummer, aantal, eenheid, leverancier, prijs_ex_btw)
      VALUES (
        ${Number(id)},
        ${omschrijving.trim()},
        ${artikelnummer?.trim() || null},
        ${Number(aantal) || 1},
        ${eenheid || 'stuk'},
        ${leverancier?.trim() || null},
        ${prijs.leeg ? null : prijs.waarde}
      )
      RETURNING *
    `
    return NextResponse.json({ item: rows[0] })
  } catch (err: any) {
    console.error('[inkoop items POST]', err)
    return NextResponse.json({ error: err.message ?? 'Onbekende fout' }, { status: 500 })
  }
}
