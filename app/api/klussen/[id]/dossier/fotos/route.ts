import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { vereisSchrijven } from '@/lib/autorisatie'
import { parseId } from '@/lib/validatie'
import { uploadTeGroot } from '@/lib/upload-controle'
import { zorgVoorDossier } from '@/lib/project-dossier'
import { bestandIdUitUrl, bewaarBestand, FOTO_TYPES_MET_HEIC, haalBestand, verwijderBestand } from '@/lib/bestanden'

const MAX_BYTES = 15 * 1024 * 1024

/* POST: foto uploaden (multipart: file, titel). Dossierfoto's zijn intern: ze worden privé
   opgeslagen en alleen via /api/bestanden/<id> aan ingelogde CRM-gebruikers geserveerd —
   nooit aan de klant, ook niet met een klantsessie. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const a = await vereisSchrijven()
  if ('fout' in a) return a.fout
  const klusId = parseId((await params).id)
  if (!klusId) return NextResponse.json({ error: 'Ongeldig id' }, { status: 400 })
  const teGroot = uploadTeGroot(req, MAX_BYTES)
  if (teGroot) return teGroot

  const form = await req.formData().catch(() => null)
  if (!form) return NextResponse.json({ error: 'Ongeldig formulier' }, { status: 400 })
  const file = form.get('file') as File | null
  if (!file) return NextResponse.json({ error: 'Geen bestand' }, { status: 400 })
  const titel = String(form.get('titel') ?? '').trim().slice(0, 80) || 'Foto'

  const klus = await sql`SELECT klant_id FROM klussen WHERE id = ${klusId}`
  if (!klus[0]) return NextResponse.json({ error: 'Project niet gevonden' }, { status: 404 })
  await zorgVoorDossier(klusId)

  const r = await bewaarBestand(file, {
    soort: 'dossierfoto', klus_id: klusId, klant_id: klus[0].klant_id ?? null,
    toegestaan: FOTO_TYPES_MET_HEIC, maxBytes: MAX_BYTES,
  })
  if ('fout' in r) return NextResponse.json({ error: r.fout }, { status: r.status })
  const foto = { url: r.url, titel, op: new Date().toISOString() }
  await sql`UPDATE project_dossier SET fotos = fotos || ${JSON.stringify([foto])}::jsonb, bijgewerkt_op = NOW() WHERE klus_id = ${klusId}`
  return NextResponse.json({ foto })
}

/* DELETE ?url=… : foto uit het dossier halen (en uit de opslag) */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const a = await vereisSchrijven()
  if ('fout' in a) return a.fout
  const klusId = parseId((await params).id)
  const url = (req.nextUrl.searchParams.get('url') ?? '').slice(0, 500)
  if (!klusId || !url) return NextResponse.json({ error: 'Ongeldige invoer' }, { status: 400 })
  const rows = await sql`
    UPDATE project_dossier
    SET fotos = COALESCE((SELECT jsonb_agg(f) FROM jsonb_array_elements(fotos) f WHERE f->>'url' <> ${url}), '[]'::jsonb),
        bijgewerkt_op = NOW()
    WHERE klus_id = ${klusId} AND fotos @> ${JSON.stringify([{ url }])}::jsonb
    RETURNING klus_id
  `
  if (!rows[0]) return NextResponse.json({ error: 'Foto niet gevonden' }, { status: 404 })
  // Alleen een dossierfoto van dít project echt weggooien
  const id = bestandIdUitUrl(url)
  const b = id ? await haalBestand(id) : null
  if (b && b.soort === 'dossierfoto' && b.klus_id === klusId) {
    await verwijderBestand(b.id).catch(err => console.error('[dossier] bestand verwijderen mislukt:', err?.message ?? err))
  }
  return NextResponse.json({ ok: true })
}
