import { NextRequest, NextResponse } from 'next/server'
import { requireSession } from '@/lib/session'
import { crediteerFactuur } from '@/lib/facturen'
import { syncNaarMoneybird } from '@/lib/moneybird-sync'

/**
 * Creditnota bij een definitieve factuur: nieuwe factuur (soort 'credit', regels negatief) met een
 * nummer uit dezelfde reeks. Gaat als creditfactuur naar Moneybird (gekoppeld aan het origineel);
 * een sync-fout blokkeert niets en wordt gemeld. Mailen kan daarna met "Versturen".
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const { id } = await params
  const factuurId = parseInt(id)
  if (isNaN(factuurId)) return NextResponse.json({ error: 'Ongeldig ID' }, { status: 400 })
  const body = await req.json().catch(() => ({}))

  try {
    const r = await crediteerFactuur(factuurId, typeof body?.reden === 'string' ? body.reden : null)
    const moneybird = await syncNaarMoneybird(r.creditId)
    return NextResponse.json({ ok: true, ...r, moneybird })
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Crediteren mislukt' }, { status: 409 })
  }
}
