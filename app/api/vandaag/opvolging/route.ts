import { NextRequest, NextResponse } from 'next/server'
import { requireSession } from '@/lib/session'
import { logOpvolging } from '@/lib/opvolgen'

// POST /api/vandaag/opvolging { doc: 'offerte'|'factuur', id, kanaal: 'whatsapp'|'mail' }
// Legt vast dat Ahmet een herinnering heeft geopend (WhatsApp of mail). Verstuurt zelf niets.
// Idempotent: dezelfde opvolging binnen een paar minuten wordt niet dubbel gelogd.
export async function POST(req: NextRequest) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const body = await req.json().catch(() => ({}))
  const doc = body?.doc === 'offerte' || body?.doc === 'factuur' ? body.doc as 'offerte' | 'factuur' : null
  const kanaal = body?.kanaal === 'whatsapp' || body?.kanaal === 'mail' ? body.kanaal as 'whatsapp' | 'mail' : null
  const id = Number(body?.id)
  if (!doc || !kanaal || !Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'Ongeldige opvolging' }, { status: 400 })
  try {
    const gelogd = await logOpvolging(doc, id, kanaal)
    return NextResponse.json({ ok: true, gelogd })
  } catch (err) {
    console.error('[vandaag/opvolging]', err)
    return NextResponse.json({ error: 'Vastleggen mislukt' }, { status: 500 })
  }
}
