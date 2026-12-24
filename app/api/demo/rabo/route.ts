import { NextRequest, NextResponse } from 'next/server'
import { requireSession } from '@/lib/session'
import { zorgVoorDemoKlant } from '@/lib/demo'
import { eigenFoutmelding } from '@/lib/foutmelding'

// Maakt (idempotent) de demo-klant voor de Rabobank-beoordeling. Alleen voor de beheerder.
export async function POST(req: NextRequest) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const body = await req.json().catch(() => ({}))
  const email = typeof body.email === 'string' ? body.email.trim() : ''
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: 'Ongeldig e-mailadres' }, { status: 400 })
  }
  try {
    const r = await zorgVoorDemoKlant(email || null)
    return NextResponse.json({ ok: true, ...r })
  } catch (err) {
    return NextResponse.json({ error: eigenFoutmelding(err, 'Aanmaken mislukt', '[demo rabo]') }, { status: 500 })
  }
}
