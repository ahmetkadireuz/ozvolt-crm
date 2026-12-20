import { NextResponse } from 'next/server'
import { requireSession } from '@/lib/session'
import { voerBoekhoudControleUit } from '@/lib/boekhouding-controle'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/** "Opnieuw controleren" op de dashboardkaart: CRM tegen Moneybird, resultaat bewaren. */
export async function POST() {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  if (!process.env.MONEYBIRD_API_TOKEN || !process.env.MONEYBIRD_ADMIN_ID) {
    return NextResponse.json({ error: 'Moneybird is niet gekoppeld' }, { status: 503 })
  }
  const r = await voerBoekhoudControleUit()
  if (r.fout) return NextResponse.json({ error: r.fout }, { status: 502 })
  return NextResponse.json({ ok: true, verschillen: r.verschillen })
}
