import { NextRequest, NextResponse } from 'next/server'
import { requireSession } from '@/lib/session'
import { bewaarAbonnement, verwijderAbonnement, vapidSleutels, stuurPushMelding } from '@/lib/melding'
import { leesJson } from '@/lib/validatie'

/** Push-endpoint: alleen een https-URL van redelijke lengte (de server stuurt hier verzoeken naartoe) */
function geldigEndpoint(v: unknown): v is string {
  if (typeof v !== 'string' || v.length > 1000) return false
  try { return new URL(v).protocol === 'https:' } catch { return false }
}
const geldigeSleutel = (v: unknown) => typeof v === 'string' && v.length > 0 && v.length <= 300

// Publieke VAPID-sleutel voor de browser
export async function GET() {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const { publicKey } = await vapidSleutels()
  return NextResponse.json({ publicKey })
}

// Dit apparaat aanmelden voor pushmeldingen (en een testmelding sturen)
export async function POST(req: NextRequest) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const body = await leesJson<{ subscription?: any; test?: unknown }>(req, { maxBytes: 10_000 })
  if (!body.ok) return body.antwoord
  const { subscription, test } = body.data
  if (!geldigEndpoint(subscription?.endpoint) || !geldigeSleutel(subscription?.keys?.p256dh) || !geldigeSleutel(subscription?.keys?.auth)) {
    return NextResponse.json({ error: 'Ongeldig abonnement' }, { status: 400 })
  }
  const apparaat = (req.headers.get('user-agent') ?? '').slice(0, 255) || null
  await bewaarAbonnement(subscription, apparaat)
  if (test) await stuurPushMelding({ titel: test === 'handmatig' ? '🔔 Testmelding' : '🔔 Meldingen staan aan', bericht: 'Zo ziet een pushmelding van het CRM eruit.', link: '/notificaties' })
  return NextResponse.json({ ok: true })
}

export async function DELETE(req: NextRequest) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const body = await leesJson(req, { maxBytes: 10_000 })
  if (!body.ok) return body.antwoord
  const { endpoint } = body.data
  if (typeof endpoint === 'string' && endpoint.length <= 1000) await verwijderAbonnement(endpoint)
  return NextResponse.json({ ok: true })
}
