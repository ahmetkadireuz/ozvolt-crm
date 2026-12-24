import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { ensurePakkettenTabellen, leesPakketInvoer, pakketBijwerken, pakketOphalen } from '@/lib/pakketten'
import { eigenaarOf403, lezerOf403, parseId } from '../eigenaar'

export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ id: string }> }

export async function GET(_req: NextRequest, { params }: Ctx) {
  const a = await lezerOf403()
  if ('fout' in a) return a.fout
  const id = parseId((await params).id)
  if (!id) return NextResponse.json({ error: 'Ongeldig id' }, { status: 400 })
  const pakket = await pakketOphalen(id, a.rol)
  if (!pakket) return NextResponse.json({ error: 'Niet gevonden' }, { status: 404 })
  return NextResponse.json({ pakket }, { headers: { 'Cache-Control': 'no-store' } })
}

// PUT /api/pakketten/[id] — volledig bijwerken; { actief: boolean } alleen = (de)activeren
export async function PUT(req: NextRequest, { params }: Ctx) {
  const a = await eigenaarOf403()
  if ('fout' in a) return a.fout
  const id = parseId((await params).id)
  if (!id) return NextResponse.json({ error: 'Ongeldig id' }, { status: 400 })
  await ensurePakkettenTabellen()
  const body = await req.json().catch(() => null)

  if (body && Object.keys(body).length === 1 && typeof body.actief === 'boolean') {
    const rows = await sql`UPDATE offerte_pakketten SET actief = ${body.actief}, bijgewerkt_op = NOW() WHERE id = ${id} RETURNING id`
    if (!rows[0]) return NextResponse.json({ error: 'Niet gevonden' }, { status: 404 })
    return NextResponse.json({ pakket: await pakketOphalen(id, a.rol) })
  }

  const invoer = leesPakketInvoer(body)
  if ('fout' in invoer) return NextResponse.json({ error: invoer.fout }, { status: 400 })
  if (!(await pakketBijwerken(id, invoer.waarden))) return NextResponse.json({ error: 'Niet gevonden' }, { status: 404 })
  return NextResponse.json({ pakket: await pakketOphalen(id, a.rol) })
}

// DELETE /api/pakketten/[id] — offertes waarin het pakket al is ingevoegd blijven ongewijzigd
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const a = await eigenaarOf403()
  if ('fout' in a) return a.fout
  const id = parseId((await params).id)
  if (!id) return NextResponse.json({ error: 'Ongeldig id' }, { status: 400 })
  await ensurePakkettenTabellen()
  const rows = await sql`DELETE FROM offerte_pakketten WHERE id = ${id} RETURNING id`
  if (!rows[0]) return NextResponse.json({ error: 'Niet gevonden' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
