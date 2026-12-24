import { NextRequest, NextResponse } from 'next/server'
import { vereisSchrijven } from '@/lib/autorisatie'
import { leesJson } from '@/lib/validatie'
import { logOpvolging } from '@/lib/opvolgen'

// POST /api/vandaag/opvolging { doc: 'offerte'|'factuur', id, kanaal: 'whatsapp'|'mail' }
// Legt vast dat Ahmet een herinnering heeft geopend (WhatsApp of mail). Verstuurt zelf niets.
// Idempotent: dezelfde opvolging binnen een paar minuten wordt niet dubbel gelogd.
export async function POST(req: NextRequest) {
  const a = await vereisSchrijven() // meekijk: 403
  if ('fout' in a) return a.fout
  const gelezen = await leesJson<Record<string, unknown>>(req, { maxBytes: 2_000 })
  if (!gelezen.ok) return gelezen.antwoord
  const body = gelezen.data as Record<string, any>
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
