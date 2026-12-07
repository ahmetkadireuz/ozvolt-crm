import { NextRequest, NextResponse } from 'next/server'
import crypto from 'crypto'
import { put, del } from '@vercel/blob'
import { sql } from '@/lib/db'
import { requireSession } from '@/lib/session'
import { zorgVoorDossier } from '@/lib/project-dossier'

const MAX_BYTES = 15 * 1024 * 1024

/* POST: foto uploaden (multipart: file, titel). Foto's zijn intern en komen niet in het klantportaal;
   het pad bevat een willekeurige sleutel zodat de URL niet te raden is. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const klusId = parseInt((await params).id)
  if (!Number.isFinite(klusId)) return NextResponse.json({ error: 'Ongeldig id' }, { status: 400 })

  const form = await req.formData()
  const file = form.get('file') as File | null
  if (!file) return NextResponse.json({ error: 'Geen bestand' }, { status: 400 })
  if (!file.type.startsWith('image/')) return NextResponse.json({ error: 'Alleen foto\'s (afbeeldingen) toegestaan' }, { status: 400 })
  if (file.size > MAX_BYTES) return NextResponse.json({ error: 'Foto is groter dan 15 MB' }, { status: 400 })
  const titel = String(form.get('titel') ?? '').trim().slice(0, 80) || 'Foto'

  const bestaat = await sql`SELECT 1 FROM klussen WHERE id = ${klusId}`
  if (!bestaat[0]) return NextResponse.json({ error: 'Project niet gevonden' }, { status: 404 })
  await zorgVoorDossier(klusId)

  const ext = (file.name.split('.').pop() ?? 'jpg').replace(/[^a-z0-9]/gi, '').slice(0, 5) || 'jpg'
  const blob = await put(`projecten/${klusId}/${crypto.randomBytes(16).toString('hex')}.${ext}`, file, { access: 'public', contentType: file.type })
  const foto = { url: blob.url, titel, op: new Date().toISOString() }
  await sql`UPDATE project_dossier SET fotos = fotos || ${JSON.stringify([foto])}::jsonb, bijgewerkt_op = NOW() WHERE klus_id = ${klusId}`
  return NextResponse.json({ foto })
}

/* DELETE ?url=… : foto uit het dossier halen (en uit de blobopslag) */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const klusId = parseInt((await params).id)
  const url = req.nextUrl.searchParams.get('url') ?? ''
  if (!Number.isFinite(klusId) || !url) return NextResponse.json({ error: 'Ongeldige invoer' }, { status: 400 })
  const rows = await sql`
    UPDATE project_dossier
    SET fotos = COALESCE((SELECT jsonb_agg(f) FROM jsonb_array_elements(fotos) f WHERE f->>'url' <> ${url}), '[]'::jsonb),
        bijgewerkt_op = NOW()
    WHERE klus_id = ${klusId} AND fotos @> ${JSON.stringify([{ url }])}::jsonb
    RETURNING klus_id
  `
  if (!rows[0]) return NextResponse.json({ error: 'Foto niet gevonden' }, { status: 404 })
  await del(url).catch(err => console.error('[dossier] blob verwijderen mislukt:', err?.message ?? err))
  return NextResponse.json({ ok: true })
}
