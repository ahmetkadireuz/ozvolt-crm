import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { requireSession } from '@/lib/session'
import { alleProducten, ensureProductenTabel, isEigenaar, leesProductInvoer, productVoorRol, rolUitSessie } from '@/lib/producten'

export const dynamic = 'force-dynamic'

// GET /api/producten?actief=1 — productlijst, gevoelige velden alleen voor de eigenaar
export async function GET(req: NextRequest) {
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const rol = rolUitSessie(session)
  const alleenActief = req.nextUrl.searchParams.get('actief') === '1'
  const rows = await alleProducten({ alleenActief })
  return NextResponse.json(
    { producten: rows.map(r => productVoorRol(r, rol)) },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}

// POST /api/producten — nieuw product (alleen eigenaar)
export async function POST(req: NextRequest) {
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const rol = rolUitSessie(session)
  if (!isEigenaar(rol)) return NextResponse.json({ error: 'Alleen de eigenaar kan producten beheren' }, { status: 403 })

  const invoer = leesProductInvoer(await req.json().catch(() => null))
  if ('fout' in invoer) return NextResponse.json({ error: invoer.fout }, { status: 400 })
  const w = invoer.waarden
  await ensureProductenTabel()
  const rows = await sql`
    INSERT INTO producten (categorie, merk, model, omschrijving, variant, capaciteit_kwh, omvormer_geintegreerd,
                           leverancier, inkoopprijs_ex, verkoopprijs_ex, btw_pct, garantie_jaren, actief, notities_intern,
                           specs, foto_url, foto_alt, datasheet_bron)
    VALUES (${w.categorie}, ${w.merk}, ${w.model}, ${w.omschrijving}, ${w.variant}, ${w.capaciteit_kwh}, ${w.omvormer_geintegreerd},
            ${w.leverancier}, ${w.inkoopprijs_ex}, ${w.verkoopprijs_ex}, ${w.btw_pct}, ${w.garantie_jaren}, ${w.actief}, ${w.notities_intern},
            ${JSON.stringify(w.specs)}::jsonb, ${w.foto_url}, ${w.foto_alt}, ${w.datasheet_bron})
    RETURNING *, FALSE AS in_offerte
  `
  return NextResponse.json({ product: productVoorRol(rows[0], rol) })
}
