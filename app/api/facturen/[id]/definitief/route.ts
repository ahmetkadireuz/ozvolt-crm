import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { requireSession } from '@/lib/session'
import { ensureFactuurKolommen } from '@/lib/facturen'
import { maakDefinitief, bedragInclBtw } from '@/lib/factuur-definitief'
import { eigenFoutmelding } from '@/lib/foutmelding'

/**
 * Knop "Definitief maken" (keuze a): concept → vast nummer, factuurdatum vandaag (NL), status
 * verstuurd en naar Moneybird. Er wordt niets gemaild. Bij een eindfactuur (50/50) geldt de
 * termijn van de instelling voor de eindfactuur.
 */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const { id } = await params
  const factuurId = parseInt(id)
  if (isNaN(factuurId)) return NextResponse.json({ error: 'Ongeldig ID' }, { status: 400 })

  await ensureFactuurKolommen()
  const f = (await sql`SELECT id, status, soort, regels, btw_pct FROM facturen WHERE id = ${factuurId}`)[0]
  if (!f) return NextResponse.json({ error: 'Factuur niet gevonden' }, { status: 404 })
  if (f.status !== 'concept') return NextResponse.json({ error: 'Deze factuur is al definitief' }, { status: 409 })
  if (f.soort !== 'credit' && bedragInclBtw(f) <= 0) {
    return NextResponse.json({ error: 'Vul eerst de factuurregels in (het bedrag is € 0)' }, { status: 400 })
  }
  try {
    const r = await maakDefinitief(factuurId, { status: 'verstuurd', reden: 'knop Definitief maken' })
    return NextResponse.json({ ok: true, factuurnummer: r.factuurnummer, moneybird: r.moneybird })
  } catch (err) {
    return NextResponse.json({ error: eigenFoutmelding(err, 'Definitief maken mislukt', '[factuur definitief]') }, { status: 400 })
  }
}
