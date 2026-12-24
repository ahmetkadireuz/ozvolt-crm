import { NextResponse } from 'next/server'
import { vereisEigenaar } from '@/lib/autorisatie'
import { abonneerTikkieWebhook, tikkieAan, TikkieFout } from '@/lib/tikkie'

const TIKKIE_WEBHOOK_PATH = '/api/webhooks/tikkie'

// Eenmalig: Tikkie laten weten waar betaalnotificaties heen moeten (instelling: alleen de eigenaar)
export async function POST() {
  const a = await vereisEigenaar()
  if ('fout' in a) return a.fout
  if (!tikkieAan()) return NextResponse.json({ ok: false, melding: '✗ Tikkie is niet ingesteld' }, { status: 400 })
  const basis = (process.env.SITE_URL ?? 'https://portaal.ozvoltelektro.nl').replace(/\/$/, '') + TIKKIE_WEBHOOK_PATH
  // Met TIKKIE_WEBHOOK_SECRET gaat het geheim mee in de URL (zie app/api/webhooks/tikkie); nooit tonen
  const geheim = process.env.TIKKIE_WEBHOOK_SECRET?.trim()
  const url = geheim ? `${basis}?sleutel=${encodeURIComponent(geheim)}` : basis
  try {
    await abonneerTikkieWebhook(url)
    return NextResponse.json({ ok: true, melding: `✓ Webhook actief: ${basis}${geheim ? ' (met geheime sleutel)' : ''}` })
  } catch (err) {
    console.error('[tikkie webhook activeren]', err instanceof Error ? err.message : err)
    // Alleen onze eigen TikkieFout-meldingen tonen (bevatten geen sleutels); al het andere generiek
    const melding = err instanceof TikkieFout ? err.message : 'Webhook activeren bij Tikkie is mislukt'
    return NextResponse.json({ ok: false, melding: '✗ ' + melding }, { status: 502 })
  }
}
