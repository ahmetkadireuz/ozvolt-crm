import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { requireSession } from '@/lib/session'
import { ensureDossierTabellen } from '@/lib/project-dossier'
import { leesJson, parseId, MAX_OMSCHRIJVING } from '@/lib/validatie'

// POST { tekst } — nieuwe interne aantekening bij een project
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const klusId = parseId((await params).id)
  if (!klusId) return NextResponse.json({ error: 'Ongeldig id' }, { status: 400 })
  const gelezen = await leesJson(req)
  if (!gelezen.ok) return gelezen.antwoord
  const body = gelezen.data
  const tekst = typeof body.tekst === 'string' ? body.tekst.trim() : ''
  if (!tekst) return NextResponse.json({ error: 'Lege aantekening' }, { status: 400 })
  if (tekst.length > MAX_OMSCHRIJVING) return NextResponse.json({ error: `Aantekening is te lang (maximaal ${MAX_OMSCHRIJVING} tekens)` }, { status: 400 })
  await ensureDossierTabellen()
  const bestaat = await sql`SELECT 1 FROM klussen WHERE id = ${klusId}`
  if (!bestaat[0]) return NextResponse.json({ error: 'Project niet gevonden' }, { status: 404 })
  const rows = await sql`INSERT INTO project_aantekeningen (klus_id, tekst) VALUES (${klusId}, ${tekst}) RETURNING id, tekst, aangemaakt_op`
  const r: any = rows[0]
  return NextResponse.json({ aantekening: { id: r.id, tekst: r.tekst, aangemaakt_op: new Date(r.aangemaakt_op).toISOString() } })
}

// DELETE ?aantekening=<id>
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const klusId = parseInt((await params).id)
  const id = parseInt(req.nextUrl.searchParams.get('aantekening') ?? '')
  if (!Number.isFinite(klusId) || !Number.isFinite(id)) return NextResponse.json({ error: 'Ongeldige invoer' }, { status: 400 })
  await ensureDossierTabellen()
  const rows = await sql`DELETE FROM project_aantekeningen WHERE id = ${id} AND klus_id = ${klusId} RETURNING id`
  if (!rows[0]) return NextResponse.json({ error: 'Niet gevonden' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
