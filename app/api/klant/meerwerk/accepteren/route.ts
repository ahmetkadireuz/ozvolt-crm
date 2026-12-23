import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { getKlantSessieFromReq } from '@/lib/klant-sessie'
import { ensureProjectbeheerTables } from '@/lib/projectbeheer'
import { leesJson, parseId, tekst, validatieAntwoord } from '@/lib/validatie'

export async function POST(req: NextRequest) {
  const klantId = await getKlantSessieFromReq(req)
  if (!klantId) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })

  const gelezen = await leesJson(req, { maxBytes: 10_000 })
  if (!gelezen.ok) return gelezen.antwoord
  const meerwerkId = parseId(gelezen.data.meerwerk_id)
  if (!meerwerkId) return NextResponse.json({ error: 'Ongeldige aanvraag' }, { status: 400 })
  let opgegevenNaam: string
  try {
    opgegevenNaam = tekst(gelezen.data.naam, { veld: 'Naam', max: 160 })
  } catch (err) {
    return validatieAntwoord(err)
  }

  await ensureProjectbeheerTables()

  // Alleen meerwerk op een klus van deze klant, en alleen vanuit status 'voorgesteld'
  const rows = await sql`
    SELECT m.id FROM project_meerwerk m
    JOIN klussen k ON k.id = m.klus_id
    WHERE m.id = ${meerwerkId} AND k.klant_id = ${klantId} AND m.status = 'voorgesteld'
  `
  if (!rows[0]) return NextResponse.json({ error: 'Meerwerk niet gevonden of al verwerkt' }, { status: 404 })

  const klantNaam = opgegevenNaam
    ? opgegevenNaam
    : (await sql`SELECT naam FROM klanten WHERE id = ${klantId}`)[0]?.naam ?? 'Klant'

  await sql`
    UPDATE project_meerwerk
    SET status = 'geaccepteerd', accepted_at = NOW(), accepted_name = ${klantNaam}
    WHERE id = ${meerwerkId} AND status = 'voorgesteld'
  `
  return NextResponse.json({ ok: true })
}
