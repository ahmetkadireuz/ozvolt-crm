import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { requireSession } from '@/lib/session'
import crypto from 'crypto'
import { leesJson, tekst, datum as leesDatum, MAX_OMSCHRIJVING } from '@/lib/validatie'
import { itemLijst, optioneelId, valideer, verplichtId } from '@/lib/invoer'

export async function GET() {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const rows = await sql`
    SELECT w.*, k.naam AS klant_naam
    FROM werkafspraken w JOIN klanten k ON k.id = w.klant_id
    ORDER BY w.aangemaakt_op DESC
  `
  return NextResponse.json(rows)
}

export async function POST(req: NextRequest) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const gelezen = await leesJson(req)
  if (!gelezen.ok) return gelezen.antwoord
  const body = gelezen.data
  const v = valideer(() => ({
    klant_id: verplichtId(body.klant_id, 'Klant'),
    klus_id: optioneelId(body.klus_id, 'Project'),
    offerte_id: optioneelId(body.offerte_id, 'Offerte'),
    datum: leesDatum(typeof body.datum === 'string' ? body.datum.slice(0, 10) : body.datum, { veld: 'Datum', verplicht: true }),
    titel: tekst(body.titel, { veld: 'Titel', max: 255 }) || null,
    afspraken: itemLijst(body.afspraken, { veld: 'Werkafspraken' }),
    notities: tekst(body.notities, { veld: 'Notities', max: MAX_OMSCHRIJVING }) || null,
  }))
  if (!v.ok) return v.antwoord

  const nrRow = await sql`SELECT COALESCE(MAX(afspraaknummer),0)+1 AS nr FROM werkafspraken`
  const afspraaknummer = nrRow[0].nr

  const token = crypto.randomBytes(32).toString('hex')
  const { klant_id, klus_id, offerte_id, datum, titel, afspraken, notities } = v.data

  const rows = await sql`
    INSERT INTO werkafspraken (afspraaknummer, klant_id, klus_id, offerte_id, datum, titel, afspraken, notities, accept_token, bijgewerkt_op)
    VALUES (${afspraaknummer}, ${klant_id}, ${klus_id}, ${offerte_id},
            ${datum}, ${titel}, ${JSON.stringify(afspraken)}::jsonb,
            ${notities}, ${token}, NOW())
    RETURNING id
  `
  return NextResponse.json({ id: rows[0].id })
}
