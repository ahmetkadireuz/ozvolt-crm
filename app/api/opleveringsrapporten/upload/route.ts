import { NextRequest, NextResponse } from 'next/server'
import { vereisSchrijven } from '@/lib/autorisatie'
import { parseId } from '@/lib/validatie'
import { uploadTeGroot } from '@/lib/upload-controle'
import { sql } from '@/lib/db'
import { bewaarBestand, FOTO_TYPES_MET_HEIC } from '@/lib/bestanden'

const MAX_BYTES = 15 * 1024 * 1024

// Foto voor een opleverrapport. Privé opgeslagen; de klant van het project ziet hem in zijn rapport.
export async function POST(req: NextRequest) {
  const a = await vereisSchrijven()
  if ('fout' in a) return a.fout
  const teGroot = uploadTeGroot(req, MAX_BYTES)
  if (teGroot) return teGroot

  const form = await req.formData().catch(() => null)
  if (!form) return NextResponse.json({ error: 'Ongeldig formulier' }, { status: 400 })
  const klusId = parseId(form.get('klus_id'))
  if (!klusId) return NextResponse.json({ error: 'Project ontbreekt' }, { status: 400 })
  const klus = await sql`SELECT klant_id FROM klussen WHERE id = ${klusId}`
  if (!klus[0]) return NextResponse.json({ error: 'Project niet gevonden' }, { status: 404 })

  const r = await bewaarBestand(form.get('file') as File | null, {
    soort: 'opleverrapport', klus_id: klusId, klant_id: klus[0].klant_id ?? null,
    toegestaan: FOTO_TYPES_MET_HEIC, maxBytes: MAX_BYTES,
  })
  if ('fout' in r) return NextResponse.json({ error: r.fout }, { status: r.status })
  return NextResponse.json({ url: r.url })
}
