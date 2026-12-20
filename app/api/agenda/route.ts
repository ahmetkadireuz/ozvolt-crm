import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { requireSession } from '@/lib/session'
import { ensureAgendaKolommen, leesAgendaInvoer } from '@/lib/agenda'

export async function POST(req: NextRequest) {
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })

  const r = leesAgendaInvoer(await req.json().catch(() => null))
  if ('fout' in r) return NextResponse.json({ error: r.fout }, { status: 400 })
  const i = r.invoer

  await ensureAgendaKolommen()
  // Tijden zijn al omgezet van Nederlandse tijd naar een echt moment (UTC) — zie lib/tijd.ts
  const rows = await sql`
    INSERT INTO agenda_items (titel, datum_start, datum_eind, notities, klant_id, klus_id, status, tijd_nl)
    VALUES (${i.titel}, ${i.start.toISOString()}, ${i.eind?.toISOString() ?? null}, ${i.notities},
            ${i.klant_id}, ${i.klus_id}, ${i.status}, TRUE)
    RETURNING *
  `
  return NextResponse.json({ item: rows[0] })
}
