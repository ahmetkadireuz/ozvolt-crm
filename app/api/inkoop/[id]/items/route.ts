import { NextRequest, NextResponse } from 'next/server'
import { leesBedrag } from '@/lib/bedrag'
import { sql } from '@/lib/db'
import { requireSession } from '@/lib/session'
import { leesJson, tekst, getal, parseId, MAX_OMSCHRIJVING } from '@/lib/validatie'
import { valideer } from '@/lib/invoer'

let _kolommenOk = false

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession()
    if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })

    const { id: idParam } = await params
    const id = parseId(idParam)
    if (!id) return NextResponse.json({ error: 'Ongeldig ID' }, { status: 400 })
    const body = await leesJson(req)
    if (!body.ok) return body.antwoord
    const v = valideer(() => ({
      omschrijving: tekst(body.data.omschrijving, { veld: 'Omschrijving', max: MAX_OMSCHRIJVING }),
      artikelnummer: tekst(body.data.artikelnummer, { veld: 'Artikelnummer', max: 100 }),
      aantal: getal(body.data.aantal, { veld: 'Aantal', min: 0, max: 1_000_000 }),
      eenheid: tekst(body.data.eenheid, { veld: 'Eenheid', max: 50 }),
      leverancier: tekst(body.data.leverancier, { veld: 'Leverancier', max: 200 }),
    }))
    if (!v.ok) return v.antwoord
    const { omschrijving, artikelnummer, aantal, eenheid, leverancier } = v.data
    const prijs_ex_btw = body.data.prijs_ex_btw

    const prijs = leesBedrag(prijs_ex_btw, { naam: 'Prijs' })
    if (!prijs.ok) return NextResponse.json({ error: prijs.fout }, { status: 400 })

    if (!omschrijving) {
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
        ${omschrijving},
        ${artikelnummer || null},
        ${Number(aantal) || 1},
        ${eenheid || 'stuk'},
        ${leverancier || null},
        ${prijs.leeg ? null : prijs.waarde}
      )
      RETURNING *
    `
    return NextResponse.json({ item: rows[0] })
  } catch (err: any) {
    console.error('[inkoop items POST]', err)
    return NextResponse.json({ error: 'Er ging iets mis' }, { status: 500 })
  }
}
