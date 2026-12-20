import { NextRequest, NextResponse } from 'next/server'
import { requireSession } from '@/lib/session'
import { isEigenaar, rolUitSessie } from '@/lib/producten-shared'
import { fotoUrlGeldig } from '@/lib/thuisbatterij'
import { STANDAARD_OMSLAG, leesInstelling, zetInstelling } from '@/lib/instellingen'

export const dynamic = 'force-dynamic'

// Standaard omslagfoto voor thuisbatterij-offertes zonder eigen foto: { url, alt } of null.
export async function GET() {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  return NextResponse.json({ foto: await leesInstelling(STANDAARD_OMSLAG) })
}

export async function PUT(req: NextRequest) {
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  if (!isEigenaar(rolUitSessie(session))) return NextResponse.json({ error: 'Alleen de eigenaar' }, { status: 403 })
  const body = await req.json().catch(() => null)
  const url = typeof body?.foto?.url === 'string' ? body.foto.url.trim() : ''
  if (url && !fotoUrlGeldig(url)) return NextResponse.json({ error: 'Ongeldige link' }, { status: 400 })
  const foto = url ? { url, alt: typeof body.foto.alt === 'string' ? body.foto.alt.trim().slice(0, 200) : '' } : null
  await zetInstelling(STANDAARD_OMSLAG, foto)
  return NextResponse.json({ ok: true, foto })
}
