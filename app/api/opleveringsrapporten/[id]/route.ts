import { NextRequest, NextResponse } from 'next/server'
import { requireSession } from '@/lib/session'
import { sql } from '@/lib/db'
import { ensureProjectbeheerTables } from '@/lib/projectbeheer'
import { werkProjectstatusBijVeilig } from '@/lib/projectstatus'
import { leesJson, MAX_OMSCHRIJVING } from '@/lib/validatie'

// Alleen een png/jpeg/webp-afbeelding als data-URL (geen svg: dat kan script bevatten), max ~1,5 MB
const HANDTEKENING_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/
function veiligeHandtekening(sig: unknown): string | null {
  return typeof sig === 'string' && sig.length <= 1_500_000 && HANDTEKENING_RE.test(sig) ? sig : null
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const { id } = await params
  const rapportId = parseInt(id)
  if (isNaN(rapportId)) return NextResponse.json({ error: 'Ongeldig ID' }, { status: 400 })

  await ensureProjectbeheerTables()
  const rows = await sql`SELECT * FROM opleveringsrapporten WHERE id = ${rapportId}`
  if (!rows[0]) return NextResponse.json({ error: 'Niet gevonden' }, { status: 404 })
  return NextResponse.json({ rapport: rows[0] })
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const { id } = await params
  const rapportId = parseInt(id)
  if (isNaN(rapportId)) return NextResponse.json({ error: 'Ongeldig ID' }, { status: 400 })

  // Ruimere limiet: twee handtekeningen als afbeelding + rapportinhoud
  const gelezen = await leesJson(req, { maxBytes: 4_000_000 })
  if (!gelezen.ok) return gelezen.antwoord
  const body = gelezen.data as Record<string, any>
  if (typeof body.titel === 'string' && body.titel.trim().length > 200) {
    return NextResponse.json({ error: 'Titel is te lang (maximaal 200 tekens)' }, { status: 400 })
  }
  if (typeof body.notities === 'string' && body.notities.length > MAX_OMSCHRIJVING) {
    return NextResponse.json({ error: `Notities zijn te lang (maximaal ${MAX_OMSCHRIJVING} tekens)` }, { status: 400 })
  }
  await ensureProjectbeheerTables()

  if (body.inhoud !== undefined) {
    await sql`UPDATE opleveringsrapporten SET inhoud = ${JSON.stringify(body.inhoud)}::jsonb, bijgewerkt_op = NOW() WHERE id = ${rapportId}`
  }
  if (typeof body.titel === 'string' && body.titel.trim()) {
    await sql`UPDATE opleveringsrapporten SET titel = ${body.titel.trim()}, bijgewerkt_op = NOW() WHERE id = ${rapportId}`
  }
  if (typeof body.notities === 'string') {
    await sql`UPDATE opleveringsrapporten SET notities = ${body.notities}, bijgewerkt_op = NOW() WHERE id = ${rapportId}`
  }
  if (body.handtekening_monteur !== undefined) {
    await sql`UPDATE opleveringsrapporten SET handtekening_monteur = ${veiligeHandtekening(body.handtekening_monteur)}, bijgewerkt_op = NOW() WHERE id = ${rapportId}`
  }
  if (body.handtekening_klant !== undefined) {
    const sig = veiligeHandtekening(body.handtekening_klant)
    await sql`
      UPDATE opleveringsrapporten
      SET handtekening_klant = ${sig},
          getekend_op = CASE WHEN ${sig !== null} THEN NOW() ELSE NULL END,
          bijgewerkt_op = NOW()
      WHERE id = ${rapportId}
    `
    // Getekend rapport kan de opleverlijst compleet maken → project afgerond (nooit terug)
    if (sig) {
      const r = await sql`SELECT klus_id FROM opleveringsrapporten WHERE id = ${rapportId}`
      await werkProjectstatusBijVeilig(r[0]?.klus_id)
    }
  }

  return NextResponse.json({ ok: true })
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const { id } = await params
  const rapportId = parseInt(id)
  if (isNaN(rapportId)) return NextResponse.json({ error: 'Ongeldig ID' }, { status: 400 })

  await ensureProjectbeheerTables()
  await sql`DELETE FROM opleveringsrapporten WHERE id = ${rapportId}`
  return NextResponse.json({ ok: true })
}
