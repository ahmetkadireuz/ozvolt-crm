import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { requireSession } from '@/lib/session'
import { ensureProjectbeheerTables } from '@/lib/projectbeheer'
import { vandaagSleutel } from '@/lib/tijd'
import { leesJson, tekst, getal, datum as leesDatum, MAX_OMSCHRIJVING } from '@/lib/validatie'
import { valideer } from '@/lib/invoer'

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const { id } = await params
  const klusId = parseInt(id)
  if (isNaN(klusId)) return NextResponse.json({ error: 'Ongeldig ID' }, { status: 400 })

  await ensureProjectbeheerTables()
  const uren = await sql`SELECT * FROM project_uren WHERE klus_id = ${klusId} ORDER BY datum DESC, id DESC`
  return NextResponse.json({ uren })
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const { id } = await params
  const klusId = parseInt(id)
  if (isNaN(klusId)) return NextResponse.json({ error: 'Ongeldig ID' }, { status: 400 })

  const gelezen = await leesJson(req)
  if (!gelezen.ok) return gelezen.antwoord
  const body = gelezen.data
  const v = valideer(() => ({
    datum: leesDatum(typeof body.datum === 'string' ? body.datum.slice(0, 10) : body.datum, { veld: 'Datum' }),
    omschrijving: tekst(body.omschrijving, { veld: 'Omschrijving', max: MAX_OMSCHRIJVING }) || null,
    uren: getal(body.uren, { veld: 'Uren', max: 1000 }),
    uurloon: getal(body.uurloon, { veld: 'Uurloon', max: 10_000 }),
  }))
  if (!v.ok) return v.antwoord
  const uren = Number(v.data.uren)
  const uurloon = Number(v.data.uurloon) > 0 ? Number(v.data.uurloon) : 65
  if (!uren || uren <= 0) return NextResponse.json({ error: 'Vul het aantal uren in' }, { status: 400 })

  await ensureProjectbeheerTables()
  const rows = await sql`
    INSERT INTO project_uren (klus_id, datum, uren, uurloon, omschrijving)
    VALUES (${klusId}, ${v.data.datum || vandaagSleutel()}, ${uren}, ${uurloon}, ${v.data.omschrijving})
    RETURNING *
  `
  return NextResponse.json({ uur: rows[0] })
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const { id } = await params
  const klusId = parseInt(id)
  const uurId = parseInt(new URL(req.url).searchParams.get('uur_id') ?? '')
  if (isNaN(klusId) || isNaN(uurId)) return NextResponse.json({ error: 'Ongeldig ID' }, { status: 400 })

  await ensureProjectbeheerTables()
  await sql`DELETE FROM project_uren WHERE id = ${uurId} AND klus_id = ${klusId}`
  return NextResponse.json({ ok: true })
}
