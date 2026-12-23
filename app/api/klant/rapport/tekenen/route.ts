import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { getKlantSessieFromReq } from '@/lib/klant-sessie'
import { ensureProjectbeheerTables } from '@/lib/projectbeheer'
import { werkProjectstatusBijVeilig } from '@/lib/projectstatus'
import { leesJson, parseId } from '@/lib/validatie'

// Handtekening als PNG-data-URL: ruim genoeg voor een tekenvak, maar geen megabytes in de database
const MAX_HANDTEKENING = 500_000

export async function POST(req: NextRequest) {
  const klantId = await getKlantSessieFromReq(req)
  if (!klantId) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })

  const gelezen = await leesJson(req, { maxBytes: MAX_HANDTEKENING + 10_000 })
  if (!gelezen.ok) return gelezen.antwoord
  const rapportId = parseId(gelezen.data.rapport_id)
  if (!rapportId) return NextResponse.json({ error: 'Ongeldig rapport' }, { status: 400 })
  const handtekening = gelezen.data.handtekening
  // Alleen een echte PNG-data-URL (base64-tekens), zodat er niets anders in een <img src> belandt
  if (typeof handtekening !== 'string' || handtekening.length > MAX_HANDTEKENING ||
      !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(handtekening)) {
    return NextResponse.json({ error: 'Plaats uw handtekening in het tekenvak' }, { status: 400 })
  }

  await ensureProjectbeheerTables()

  // Alleen het eigen rapport, en alleen als er nog niet getekend is
  const rows = await sql`
    SELECT id, klus_id, handtekening_klant FROM opleveringsrapporten
    WHERE id = ${rapportId} AND klant_id = ${klantId}
  `
  if (!rows[0]) return NextResponse.json({ error: 'Rapport niet gevonden' }, { status: 404 })
  if (rows[0].handtekening_klant) return NextResponse.json({ error: 'Dit rapport is al ondertekend' }, { status: 409 })

  await sql`
    UPDATE opleveringsrapporten
    SET handtekening_klant = ${handtekening}, getekend_op = NOW(), bijgewerkt_op = NOW()
    WHERE id = ${rapportId} AND klant_id = ${klantId} AND handtekening_klant IS NULL
  `
  // Getekend rapport kan de opleverlijst compleet maken → project afgerond
  await werkProjectstatusBijVeilig(rows[0].klus_id)
  return NextResponse.json({ ok: true })
}
