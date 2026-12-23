import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { requireSession } from '@/lib/session'
import { AGENDA_STATUSSEN, ensureAgendaKolommen, leesAgendaInvoer } from '@/lib/agenda'
import { parseId } from '@/lib/validatie'

type Ctx = { params: Promise<{ id: string }> }

// Volledig bewerken: titel, tijden (= verplaatsen), duur, klant/project, notities, status
export async function PUT(req: NextRequest, props: Ctx) {
  const params = await props.params
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })

  const id = Number(params.id)
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'Ongeldig id' }, { status: 400 })

  const r = leesAgendaInvoer(await req.json().catch(() => null))
  if ('fout' in r) return NextResponse.json({ error: r.fout }, { status: 400 })
  const i = r.invoer

  await ensureAgendaKolommen()
  const rows = await sql`
    UPDATE agenda_items
    SET titel = ${i.titel}, datum_start = ${i.start.toISOString()}, datum_eind = ${i.eind?.toISOString() ?? null},
        notities = ${i.notities}, klant_id = ${i.klant_id}, klus_id = ${i.klus_id}, status = ${i.status},
        tijd_nl = TRUE, bijgewerkt_op = NOW()
    WHERE id = ${id}
    RETURNING *
  `
  if (!rows[0]) return NextResponse.json({ error: 'Afspraak niet gevonden' }, { status: 404 })
  return NextResponse.json({ item: rows[0] })
}

// Alleen de status wijzigen (bijv. voltooid/geannuleerd)
export async function PATCH(req: NextRequest, props: Ctx) {
  const params = await props.params
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })

  const { status } = await req.json().catch(() => ({}))
  if (!(AGENDA_STATUSSEN as readonly string[]).includes(status)) {
    return NextResponse.json({ error: 'Onbekende status' }, { status: 400 })
  }
  const id = parseId(params.id)
  if (!id) return NextResponse.json({ error: 'Ongeldig id' }, { status: 400 })
  await sql`UPDATE agenda_items SET status = ${status} WHERE id = ${id}`
  return NextResponse.json({ ok: true })
}

export async function DELETE(_: NextRequest, props: Ctx) {
  const params = await props.params
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })

  const id = parseId(params.id)
  if (!id) return NextResponse.json({ error: 'Ongeldig id' }, { status: 400 })
  await sql`DELETE FROM agenda_items WHERE id = ${id}`
  return NextResponse.json({ ok: true })
}
