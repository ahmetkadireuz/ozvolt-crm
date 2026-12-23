import { NextRequest, NextResponse } from 'next/server'
import { requireSession } from '@/lib/session'
import { maakFactuurVanOfferte } from '@/lib/facturen'
import { eigenFoutmelding } from '@/lib/foutmelding'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const { id } = await params

  try {
    // Offertekorting gaat mee als negatieve regel; nummer volgens F<jj><nr>.
    // Offerte op 50/50: direct gesplitst, factuurId is dan de voorschotfactuur
    const factuur = await maakFactuurVanOfferte(parseInt(id))
    return NextResponse.json({ factuurId: factuur.id })
  } catch (err) {
    const msg = eigenFoutmelding(err, 'Factuur maken mislukt', '[offerte → factuur]')
    return NextResponse.json({ error: msg }, { status: msg === 'Offerte niet gevonden' ? 404 : 500 })
  }
}
