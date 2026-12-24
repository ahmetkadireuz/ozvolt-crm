import { NextRequest, NextResponse } from 'next/server'
import { requireSession } from '@/lib/session'
import { zetOpVervallen } from '@/lib/facturen'
import { eigenFoutmelding } from '@/lib/foutmelding'

/**
 * Onbetaalde factuur die niet in Moneybird staat op 'vervallen' (verplichte reden).
 * Het nummer blijft bestaan; de factuur telt niet mee in de omzet en gaat nooit naar Moneybird.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const { id } = await params
  const factuurId = parseInt(id)
  if (isNaN(factuurId)) return NextResponse.json({ error: 'Ongeldig ID' }, { status: 400 })
  const body = await req.json().catch(() => ({}))

  try {
    await zetOpVervallen(factuurId, String(body?.reden ?? ''))
    return NextResponse.json({ ok: true })
  } catch (err) {
    return NextResponse.json({ error: eigenFoutmelding(err, 'Vervallen mislukt', '[factuur vervallen]') }, { status: 409 })
  }
}
