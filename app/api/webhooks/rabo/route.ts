import { NextRequest, NextResponse } from 'next/server'
import { controleerMelding, haalOrderResultaten } from '@/lib/rabo-smartpay'
import { verwerkOrderResultaat } from '@/lib/betaalpogingen'
import { leesJson } from '@/lib/validatie'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Rabo Smart Pay meldt hier dat er orderstatussen klaarstaan (merchant.order.status.changed).
// De melding zelf bevat geen status: we controleren de handtekening, halen de resultaten met het
// token uit de melding op (ook vervolgpagina's), controleren ook daarvan de handtekening en
// verwerken elke order idempotent. In te stellen in het Smart Pay Dashboard (zie Instellingen → Boekhouding).
export async function POST(req: NextRequest) {
  // Body begrenzen; een melding is een paar honderd bytes. Zonder geldige handtekening (HMAC-SHA512,
  // constant-time vergeleken in lib/rabo-smartpay.ts) wordt niets opgehaald of gewijzigd.
  const gelezen = await leesJson(req, { maxBytes: 20_000 })
  if (!gelezen.ok) return NextResponse.json({ ok: false, error: 'Ongeldige melding' }, { status: 401 })
  const check = controleerMelding(gelezen.data)
  if (!check.ok) {
    console.warn('[rabo webhook] geweigerd:', check.reden)
    return NextResponse.json({ ok: false, error: 'Ongeldige melding' }, { status: 401 })
  }
  try {
    const resultaten = await haalOrderResultaten(check.melding)
    const uit: string[] = []
    for (const r of resultaten) {
      try {
        uit.push(await verwerkOrderResultaat(r))
      } catch (err) {
        console.error('[rabo webhook] verwerken', r?.merchantOrderId, err instanceof Error ? err.message : err)
      }
    }
    console.log('[rabo webhook]', uit.join(' | ') || 'geen resultaten')
    return NextResponse.json({ ok: true, verwerkt: uit.length })
  } catch (err) {
    console.error('[rabo webhook]', err instanceof Error ? err.message : err)
    // 500: Rabo probeert het later opnieuw; de cron en de terugkeer van de klant zijn het vangnet
    return NextResponse.json({ ok: false }, { status: 500 })
  }
}

export async function GET() {
  return NextResponse.json({ ok: true })
}
