import { NextRequest, NextResponse } from 'next/server'
import { requireSession } from '@/lib/session'
import { isEigenaar, rolUitSessie } from '@/lib/producten-shared'
import { leesBetaaltermijnen, zetBetaaltermijnen } from '@/lib/facturen'

export const dynamic = 'force-dynamic'

// Betalingstermijn voor nieuwe facturen: { standaard, eind } in dagen (eind null = gelijk aan standaard).
export async function GET() {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  return NextResponse.json(await leesBetaaltermijnen())
}

export async function PUT(req: NextRequest) {
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  if (!isEigenaar(rolUitSessie(session))) return NextResponse.json({ error: 'Alleen de eigenaar' }, { status: 403 })
  const body = await req.json().catch(() => null)
  try {
    return NextResponse.json({ ok: true, ...(await zetBetaaltermijnen({ standaard: body?.standaard, eind: body?.eind })) })
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Opslaan mislukt' }, { status: 400 })
  }
}
