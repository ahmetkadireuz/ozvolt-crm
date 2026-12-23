import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { requireSession } from '@/lib/session'
import { leesJson, parseId, tekst, datum as leesDatum, MAX_OMSCHRIJVING } from '@/lib/validatie'
import { itemLijst, optioneelId, valideer, verplichtId } from '@/lib/invoer'

const AFSPRAAK_STATUSSEN = ['concept', 'gestuurd', 'geaccepteerd', 'verlopen']

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const { id } = await params
  const rows = await sql`
    SELECT w.*, k.naam AS klant_naam, k.email AS klant_email
    FROM werkafspraken w JOIN klanten k ON k.id = w.klant_id
    WHERE w.id = ${parseId(id) ?? 0}
  `
  if (!rows[0]) return NextResponse.json({ error: 'Niet gevonden' }, { status: 404 })
  return NextResponse.json(rows[0])
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const afspraakId = parseId((await params).id)
  if (!afspraakId) return NextResponse.json({ error: 'Ongeldig id' }, { status: 400 })
  const gelezen = await leesJson(req)
  if (!gelezen.ok) return gelezen.antwoord
  const body = gelezen.data

  if (body.status) {
    if (typeof body.status !== 'string' || !AFSPRAAK_STATUSSEN.includes(body.status)) {
      return NextResponse.json({ error: 'Onbekende status' }, { status: 400 })
    }
    await sql`UPDATE werkafspraken SET status = ${body.status}, bijgewerkt_op = NOW() WHERE id = ${afspraakId}`
    return NextResponse.json({ ok: true })
  }

  const v = valideer(() => ({
    klant_id: verplichtId(body.klant_id, 'Klant'),
    klus_id: optioneelId(body.klus_id, 'Project'),
    datum: leesDatum(typeof body.datum === 'string' ? body.datum.slice(0, 10) : body.datum, { veld: 'Datum', verplicht: true }),
    titel: tekst(body.titel, { veld: 'Titel', max: 255 }) || null,
    afspraken: itemLijst(body.afspraken, { veld: 'Werkafspraken' }),
    notities: tekst(body.notities, { veld: 'Notities', max: MAX_OMSCHRIJVING }) || null,
  }))
  if (!v.ok) return v.antwoord
  const { klant_id, klus_id, datum, titel, afspraken, notities } = v.data
  await sql`
    UPDATE werkafspraken SET
      klant_id = ${klant_id},
      klus_id = ${klus_id},
      datum = ${datum},
      titel = ${titel},
      afspraken = ${JSON.stringify(afspraken)}::jsonb,
      notities = ${notities},
      bijgewerkt_op = NOW()
    WHERE id = ${afspraakId}
  `
  return NextResponse.json({ ok: true })
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const afspraakId = parseId((await params).id)
  if (!afspraakId) return NextResponse.json({ error: 'Ongeldig id' }, { status: 400 })
  await sql`DELETE FROM werkafspraken WHERE id = ${afspraakId}`
  return NextResponse.json({ ok: true })
}
