import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { requireSession } from '@/lib/session'
import { ensureProductenTabel, isEigenaar, leesProductInvoer, productInOfferte, productVoorRol, rolUitSessie } from '@/lib/producten'

export const dynamic = 'force-dynamic'

async function eigenaarOf403() {
  const session = await requireSession()
  if (!session) return { fout: NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 }) }
  const rol = rolUitSessie(session)
  if (!isEigenaar(rol)) return { fout: NextResponse.json({ error: 'Alleen de eigenaar kan producten beheren' }, { status: 403 }) }
  return { rol }
}

const parseId = (id: string) => (/^\d+$/.test(id) ? parseInt(id) : null)

// PUT /api/producten/[id] — volledig bijwerken; { actief: boolean } alleen = (de)activeren
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const a = await eigenaarOf403()
  if ('fout' in a) return a.fout
  const id = parseId((await params).id)
  if (!id) return NextResponse.json({ error: 'Ongeldig id' }, { status: 400 })
  await ensureProductenTabel()
  const body = await req.json().catch(() => null)

  if (body && Object.keys(body).length === 1 && typeof body.actief === 'boolean') {
    const rows = await sql`UPDATE producten SET actief = ${body.actief}, bijgewerkt_op = NOW() WHERE id = ${id} RETURNING *`
    if (!rows[0]) return NextResponse.json({ error: 'Niet gevonden' }, { status: 404 })
    return NextResponse.json({ product: productVoorRol({ ...rows[0], in_offerte: await productInOfferte(id) }, a.rol) })
  }

  const invoer = leesProductInvoer(body)
  if ('fout' in invoer) return NextResponse.json({ error: invoer.fout }, { status: 400 })
  const w = invoer.waarden
  const rows = await sql`
    UPDATE producten SET
      categorie = ${w.categorie}, merk = ${w.merk}, model = ${w.model}, omschrijving = ${w.omschrijving},
      variant = ${w.variant}, capaciteit_kwh = ${w.capaciteit_kwh}, omvormer_geintegreerd = ${w.omvormer_geintegreerd},
      leverancier = ${w.leverancier}, inkoopprijs_ex = ${w.inkoopprijs_ex}, verkoopprijs_ex = ${w.verkoopprijs_ex},
      btw_pct = ${w.btw_pct}, garantie_jaren = ${w.garantie_jaren}, actief = ${w.actief},
      notities_intern = ${w.notities_intern}, specs = ${JSON.stringify(w.specs)}::jsonb,
      foto_url = ${w.foto_url}, foto_alt = ${w.foto_alt}, datasheet_bron = ${w.datasheet_bron}, bijgewerkt_op = NOW()
    WHERE id = ${id}
    RETURNING *
  `
  if (!rows[0]) return NextResponse.json({ error: 'Niet gevonden' }, { status: 404 })
  return NextResponse.json({ product: productVoorRol({ ...rows[0], in_offerte: await productInOfferte(id) }, a.rol) })
}

// DELETE /api/producten/[id] — alleen als het product in geen enkele offerte staat; anders deactiveren
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const a = await eigenaarOf403()
  if ('fout' in a) return a.fout
  const id = parseId((await params).id)
  if (!id) return NextResponse.json({ error: 'Ongeldig id' }, { status: 400 })
  await ensureProductenTabel()
  if (await productInOfferte(id)) {
    return NextResponse.json({ error: 'Dit product staat in een offerte en kan niet verwijderd worden. Zet het op inactief.' }, { status: 409 })
  }
  const rows = await sql`DELETE FROM producten WHERE id = ${id} RETURNING id`
  if (!rows[0]) return NextResponse.json({ error: 'Niet gevonden' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
