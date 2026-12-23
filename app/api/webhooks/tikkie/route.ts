import { NextRequest, NextResponse } from 'next/server'
import { tikkieAan, verwerkTikkieBetaling } from '@/lib/tikkie'
import { gelijkGeheim, leesJson } from '@/lib/validatie'

// Tikkie stuurt een notificatie bij elke betaling op een betaalverzoek.
// Activeren: Instellingen → Boekhouding → "Tikkie-webhook activeren".
// De payload wordt niet vertrouwd: we halen de betalingen zelf op bij Tikkie
// en zetten de factuur pas op betaald als het betaalde bedrag ≥ factuurbedrag.
//
// Tikkie ondertekent zijn notificaties niet. Is TIKKIE_WEBHOOK_SECRET ingesteld, dan zit dat geheim
// in de geregistreerde webhook-URL (?sleutel=…, zie /api/tikkie/webhook-activeren) en wordt elke
// melding zonder dat geheim (constant-time vergeleken) met 401 geweigerd. Na het instellen de
// webhook één keer opnieuw activeren.

export async function POST(req: NextRequest) {
  const geheim = process.env.TIKKIE_WEBHOOK_SECRET?.trim()
  if (geheim && !gelijkGeheim(req.nextUrl.searchParams.get('sleutel'), geheim)) {
    console.warn('[tikkie webhook] geweigerd: sleutel ontbreekt of klopt niet')
    return NextResponse.json({ ok: false, error: 'Niet geautoriseerd' }, { status: 401 })
  }

  const gelezen = await leesJson<Record<string, unknown>>(req, { maxBytes: 100_000 })
  if (!gelezen.ok) return gelezen.antwoord
  const body = gelezen.data
  const token = typeof body.paymentRequestToken === 'string' ? body.paymentRequestToken : null
  if (!token || !/^[A-Za-z0-9_-]{1,100}$/.test(token)) return NextResponse.json({ ok: true, skip: 'geen betaalverzoek' })
  if (!tikkieAan()) return NextResponse.json({ ok: true, skip: 'tikkie niet ingesteld' })

  try {
    const r = await verwerkTikkieBetaling(token)
    return NextResponse.json({ ok: true, betaald: r.betaald })
  } catch (err) {
    console.error('[tikkie webhook]', err instanceof Error ? err.message : err)
    // 500 zodat Tikkie het later opnieuw probeert; de cron is het vangnet
    return NextResponse.json({ ok: false }, { status: 500 })
  }
}

export async function GET() {
  return NextResponse.json({ ok: true })
}
