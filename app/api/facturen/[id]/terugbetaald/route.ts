import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { requireSession } from '@/lib/session'
import { ensureFactuurKolommen, logFactuur } from '@/lib/facturen'
import { naBetaling } from '@/lib/factuur-definitief'

/**
 * Creditnota bij een al betaalde factuur: het bedrag is aan de klant terugbetaald.
 * Pas dan gaat de creditnota van 'terug_te_betalen' naar afgerond ('betaald'). De terugbetaling gaat
 * naar Moneybird op de tussenrekening MONEYBIRD_REKENING_HANDMATIG (anders: melding om af te letteren).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const { id } = await params
  const factuurId = parseInt(id)
  if (isNaN(factuurId)) return NextResponse.json({ error: 'Ongeldig ID' }, { status: 400 })
  const body = await req.json().catch(() => ({}))
  const datum = typeof body?.datum === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.datum) ? body.datum : null

  await ensureFactuurKolommen()
  const r = await sql`
    UPDATE facturen SET status = 'betaald', betaald_via = 'terugbetaald',
      betaald_op = COALESCE(${datum}::date::timestamptz, NOW()), bijgewerkt_op = NOW()
    WHERE id = ${factuurId} AND soort = 'credit' AND status = 'terug_te_betalen'
    RETURNING id
  `
  if (!r[0]) return NextResponse.json({ error: 'Alleen een creditnota die nog terugbetaald moet worden kan op "Terugbetaald".' }, { status: 409 })
  await logFactuur(factuurId, 'status', { oud: 'terug_te_betalen', nieuw: 'betaald', reden: 'terugbetaald aan de klant' })
  const moneybird = await naBetaling(factuurId, 'terugbetaald', datum)
  return NextResponse.json({ ok: true, moneybird })
}
