import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { vereisSchrijven } from '@/lib/autorisatie'
import { leesJson, parseId } from '@/lib/validatie'
import { uploadTeGroot } from '@/lib/upload-controle'
import { bewaarFoto } from '@/lib/foto-upload'
import { bewaarBestand, DOCUMENT_TYPES } from '@/lib/bestanden'

const MAX_BIJLAGE = 20 * 1024 * 1024

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const a = await vereisSchrijven()
  if ('fout' in a) return a.fout
  const { id } = await params
  const offerteId = parseId(id)
  if (!offerteId) return NextResponse.json({ error: 'Ongeldige offerte' }, { status: 400 })
  const teGroot = uploadTeGroot(req, MAX_BIJLAGE)
  if (teGroot) return teGroot

  const rows = await sql`SELECT klant_id, bijlagen FROM offertes WHERE id = ${offerteId}`
  if (!rows[0]) return NextResponse.json({ error: 'Offerte niet gevonden' }, { status: 404 })
  const klantId = rows[0].klant_id ?? null

  const form = await req.formData().catch(() => null)
  if (!form) return NextResponse.json({ error: 'Ongeldig formulier' }, { status: 400 })
  const file = form.get('file') as File | null
  if (!file) return NextResponse.json({ error: 'Geen bestand' }, { status: 400 })

  // Foto voor de offertepagina (omslag of schouw): alleen opslaan, niet als bijlage toevoegen.
  // De link komt in offertes.batterij zodra de offerte wordt opgeslagen.
  if (form.get('soort') === 'foto') {
    const r = await bewaarFoto(file, { soort: 'offertefoto', offerte_id: offerteId, klant_id: klantId })
    if ('fout' in r) return NextResponse.json({ error: r.fout }, { status: r.status })
    return NextResponse.json({ ok: true, url: r.url })
  }

  const r = await bewaarBestand(file, {
    soort: 'offertebijlage', offerte_id: offerteId, klant_id: klantId,
    toegestaan: DOCUMENT_TYPES, maxBytes: MAX_BIJLAGE,
  })
  if ('fout' in r) return NextResponse.json({ error: r.fout }, { status: r.status })

  // Bijlage opslaan in DB (alleen de eigen /api/bestanden-link)
  const bijlage = { naam: r.naam ?? `bijlage.${r.type}`, url: r.url, type: r.type, grootte: r.grootte }
  const bestaand: any[] = Array.isArray(rows[0].bijlagen) ? rows[0].bijlagen : []
  await sql`UPDATE offertes SET bijlagen = ${JSON.stringify([...bestaand, bijlage])}::jsonb, bijgewerkt_op = NOW() WHERE id = ${offerteId}`

  return NextResponse.json({ ok: true, bijlage })
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const a = await vereisSchrijven()
  if ('fout' in a) return a.fout
  const { id } = await params
  const offerteId = parseId(id)
  if (!offerteId) return NextResponse.json({ error: 'Ongeldige offerte' }, { status: 400 })
  const body = await leesJson(req, { maxBytes: 10_000 })
  if (!body.ok) return body.antwoord
  const url = body.data.url
  if (typeof url !== 'string' || !url || url.length > 2000) return NextResponse.json({ error: 'Ongeldige bijlage' }, { status: 400 })

  const rows = await sql`SELECT bijlagen FROM offertes WHERE id = ${offerteId}`
  if (!rows[0]) return NextResponse.json({ error: 'Offerte niet gevonden' }, { status: 404 })
  const bestaand: any[] = Array.isArray(rows[0]?.bijlagen) ? rows[0].bijlagen : []
  const gefilterd = bestaand.filter((b: any) => b.url !== url)
  await sql`UPDATE offertes SET bijlagen = ${JSON.stringify(gefilterd)}::jsonb, bijgewerkt_op = NOW() WHERE id = ${offerteId}`

  return NextResponse.json({ ok: true })
}
