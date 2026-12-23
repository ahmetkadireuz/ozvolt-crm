import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { requireSession } from '@/lib/session'
import { leesJson, parseId } from '@/lib/validatie'

export async function PATCH(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const id = parseId(params.id)
  if (!id) return NextResponse.json({ error: 'Ongeldig id' }, { status: 400 })
  const body = await leesJson(req)
  if (!body.ok) return body.antwoord
  const { gelezen } = body.data
  if (typeof gelezen !== 'boolean') return NextResponse.json({ error: 'Ongeldige invoer' }, { status: 400 })
  await sql`UPDATE admin_notifications SET gelezen = ${gelezen} WHERE id = ${id}`
  return NextResponse.json({ ok: true })
}

export async function DELETE(_: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const id = parseId(params.id)
  if (!id) return NextResponse.json({ error: 'Ongeldig id' }, { status: 400 })
  await sql`DELETE FROM admin_notifications WHERE id = ${id}`
  return NextResponse.json({ ok: true })
}
