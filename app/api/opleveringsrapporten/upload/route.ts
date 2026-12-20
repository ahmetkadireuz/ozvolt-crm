import { NextRequest, NextResponse } from 'next/server'
import { requireSession } from '@/lib/session'
import { sql } from '@/lib/db'
import { bewaarBestand, FOTO_TYPES_MET_HEIC } from '@/lib/bestanden'

const MAX_BYTES = 15 * 1024 * 1024

// Foto voor een opleverrapport. Privé opgeslagen; de klant van het project ziet hem in zijn rapport.
export async function POST(req: NextRequest) {
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })

  const form = await req.formData()
  const klusId = parseInt(String(form.get('klus_id') ?? ''))
  if (!Number.isFinite(klusId)) return NextResponse.json({ error: 'Project ontbreekt' }, { status: 400 })
  const klus = await sql`SELECT klant_id FROM klussen WHERE id = ${klusId}`
  if (!klus[0]) return NextResponse.json({ error: 'Project niet gevonden' }, { status: 404 })

  const r = await bewaarBestand(form.get('file') as File | null, {
    soort: 'opleverrapport', klus_id: klusId, klant_id: klus[0].klant_id ?? null,
    toegestaan: FOTO_TYPES_MET_HEIC, maxBytes: MAX_BYTES,
  })
  if ('fout' in r) return NextResponse.json({ error: r.fout }, { status: r.status })
  return NextResponse.json({ url: r.url })
}
