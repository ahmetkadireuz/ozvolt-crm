import { NextRequest, NextResponse } from 'next/server'
import { requireSession } from '@/lib/session'
import { isEigenaar, rolUitSessie } from '@/lib/producten-shared'
import { bewaarFoto, MAX_FOTO_BYTES } from '@/lib/foto-upload'
import { uploadTeGroot } from '@/lib/upload-controle'

export const dynamic = 'force-dynamic'

// POST /api/fotos — foto voor de productlijst of de instellingen (alleen eigenaar).
// Velden: file, map ('producten' | 'instellingen'). Geeft { url } terug.
export async function POST(req: NextRequest) {
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  if (!isEigenaar(rolUitSessie(session))) return NextResponse.json({ error: 'Alleen de eigenaar kan foto’s beheren' }, { status: 403 })
  const teGroot = uploadTeGroot(req, MAX_FOTO_BYTES)
  if (teGroot) return teGroot
  const form = await req.formData().catch(() => null)
  if (!form) return NextResponse.json({ error: 'Ongeldig formulier' }, { status: 400 })
  const map = form.get('map') === 'instellingen' ? 'instellingen' : 'producten'
  const r = await bewaarFoto(form.get('file') as File | null, { soort: map === 'instellingen' ? 'instelling' : 'product' })
  if ('fout' in r) return NextResponse.json({ error: r.fout }, { status: r.status })
  return NextResponse.json({ ok: true, url: r.url })
}
