import { NextResponse } from 'next/server'
import { requireSession } from '@/lib/session'
import { testRaboKoppeling } from '@/lib/rabo-smartpay'

export const runtime = 'nodejs'

// Instellingen → Boekhouding → "Test koppeling": alleen de refresh-call, nooit sleutels terug
export async function POST() {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  return NextResponse.json(await testRaboKoppeling())
}
