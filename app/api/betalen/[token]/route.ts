import { NextRequest, NextResponse } from 'next/server'
import { betaalProvider } from '@/lib/betalen'
import { startBetaling, SITE } from '@/lib/betaalpogingen'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// "Betalen met iDEAL | Wero" op /betalen/<token>: maakt (of hergebruikt) een Rabo-order voor het
// actuele factuurbedrag en stuurt de klant door naar de Rabo-betaalpagina. Formulier-POST: werkt zonder JS.
export async function POST(_req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const terug = (fout?: string) =>
    NextResponse.redirect(`${SITE}/betalen/${encodeURIComponent(token)}${fout ? `?fout=${encodeURIComponent(fout)}` : ''}`, 303)
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return NextResponse.json({ error: 'Niet gevonden' }, { status: 404 })
  if (betaalProvider() !== 'rabo') return terug('Online betalen via deze link is (nog) niet beschikbaar')
  try {
    const r = await startBetaling(token)
    if ('fout' in r) return terug(r.fout)
    return NextResponse.redirect(r.redirectUrl, 303)
  } catch (err) {
    console.error('[betalen start]', err instanceof Error ? err.message : err)
    return terug('Online betalen lukt nu even niet. Probeer het later opnieuw.')
  }
}
