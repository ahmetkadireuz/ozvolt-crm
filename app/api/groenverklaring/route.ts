import { NextRequest, NextResponse } from 'next/server'
import { requireSession } from '@/lib/session'
import { sql } from '@/lib/db'
import { bewaarBestand, DOCUMENT_TYPES } from '@/lib/bestanden'

const MAX_BYTES = 20 * 1024 * 1024

export async function POST(req: NextRequest) {
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })

  const form = await req.formData()
  const file = form.get('file') as File | null
  const klant_id = form.get('klant_id') as string | null
  const naam = form.get('naam') as string | null

  if (!file || !klant_id) return NextResponse.json({ error: 'Bestand en klant_id vereist' }, { status: 400 })

  // Zorg dat de tabel bestaat
  await sql`
    CREATE TABLE IF NOT EXISTS groenverklaringen (
      id            SERIAL PRIMARY KEY,
      klant_id      INTEGER NOT NULL REFERENCES klanten(id) ON DELETE CASCADE,
      naam          VARCHAR(255) NOT NULL,
      url           TEXT NOT NULL,
      aangemaakt_op TIMESTAMPTZ DEFAULT NOW()
    )
  `

  const klantId = Number(klant_id)
  if (!Number.isInteger(klantId) || klantId <= 0) return NextResponse.json({ error: 'Ongeldige klant' }, { status: 400 })
  const klant = await sql`SELECT 1 FROM klanten WHERE id = ${klantId}`
  if (!klant[0]) return NextResponse.json({ error: 'Klant niet gevonden' }, { status: 404 })

  // Privé opslaan; in de database komt alleen /api/bestanden/<id>
  const r = await bewaarBestand(file, { soort: 'groenverklaring', klant_id: klantId, toegestaan: DOCUMENT_TYPES, maxBytes: MAX_BYTES })
  if ('fout' in r) return NextResponse.json({ error: r.fout }, { status: r.status })
  const blobUrl = r.url

  try {
    await sql`
      INSERT INTO groenverklaringen (klant_id, naam, url, aangemaakt_op)
      VALUES (${klantId}, ${(naam || r.naam || 'Document').slice(0, 255)}, ${blobUrl}, NOW())
    `
  } catch (err: any) {
    console.error('[groenverklaring db]', err)
    return NextResponse.json({ error: 'Opslaan in database mislukt: ' + (err?.message ?? 'DB fout') }, { status: 500 })
  }

  return NextResponse.json({ url: blobUrl })
}

export async function GET(req: NextRequest) {
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })

  const klant_id = req.nextUrl.searchParams.get('klant_id')
  if (!klant_id) return NextResponse.json({ error: 'klant_id vereist' }, { status: 400 })

  const rows = await sql`SELECT * FROM groenverklaringen WHERE klant_id = ${Number(klant_id)} ORDER BY aangemaakt_op DESC`
  return NextResponse.json(rows)
}

export async function DELETE(req: NextRequest) {
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })

  const { id } = await req.json()
  await sql`DELETE FROM groenverklaringen WHERE id = ${id}`
  return NextResponse.json({ ok: true })
}
