import { NextRequest, NextResponse } from 'next/server'
import { requireSession } from '@/lib/session'
import { corrigeerOudeAgendaTijden, markeerAgendaTijdenGoed, oudeAgendaItems } from '@/lib/agenda'

// Eenmalige correctie van afspraken die vóór de tijdzone-fix zijn opgeslagen (zie lib/agenda.ts).
// Draait alleen als Ahmet op de knop in de agenda drukt; idempotent (tweede keer = 0 wijzigingen).

export async function GET() {
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  return NextResponse.json({ items: await oudeAgendaItems() })
}

export async function POST(req: NextRequest) {
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })

  const body = await req.json().catch(() => ({}))
  const ids = (n: unknown): number[] =>
    Array.isArray(n) ? n.map(Number).filter(x => Number.isInteger(x) && x > 0) : []

  const gecorrigeerd = await corrigeerOudeAgendaTijden(ids(body.corrigeer))
  const goed = await markeerAgendaTijdenGoed(ids(body.goed))
  return NextResponse.json({ ok: true, gecorrigeerd, goed })
}
