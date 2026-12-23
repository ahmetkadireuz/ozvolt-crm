import { NextRequest, NextResponse } from 'next/server'
import { requireSession } from '@/lib/session'
import { isEigenaar, regelVoorRol, rolUitSessie } from '@/lib/producten'
import { zetInstelling } from '@/lib/instellingen'
import { BATTERIJ_STANDAARD_SLEUTEL, leesBatterijStandaard } from '@/lib/batterij-standaard'
import { leesBatterij } from '@/lib/thuisbatterij'

export const dynamic = 'force-dynamic'

// Standaard voor een thuisbatterij-offerte: het blok "Thuisbatterij" plus de offerteregels.
// GET geeft de opgeslagen standaard, of anders een startversie uit de productlijst (lib/batterij-standaard.ts).

export async function GET() {
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const rol = rolUitSessie(session)
  const s = await leesBatterijStandaard()
  if (!s) return NextResponse.json({ standaard: null })
  // Inkoopprijzen alleen voor de eigenaar
  return NextResponse.json({ standaard: { ...s, regels: (s.regels ?? []).map(r => regelVoorRol(r, rol)) } }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function PUT(req: NextRequest) {
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  if (!isEigenaar(rolUitSessie(session))) return NextResponse.json({ error: 'Alleen de eigenaar' }, { status: 403 })
  const body = await req.json().catch(() => null)
  const b = leesBatterij(body?.batterij)
  if (!b) return NextResponse.json({ error: 'Geen thuisbatterij-gegevens' }, { status: 400 })
  // Klantgebonden delen niet in de standaard: schouwfoto's en vastgelegde productgegevens
  delete b.snapshot
  delete b.standaard_omslag
  b.schouw_fotos = []
  const regels = (Array.isArray(body?.regels) ? body.regels : []).slice(0, 50)
    .filter((r: any) => r && typeof r === 'object' && String(r.omschrijving ?? '').trim())
    .map((r: any) => ({
      omschrijving: String(r.omschrijving).slice(0, 500), beschrijving: String(r.beschrijving ?? '').slice(0, 5000),
      aantal: Number(r.aantal) || 0, prijs: Number(r.prijs) || 0, btw: Number(r.btw ?? 21),
      ...(r.product_id != null && Number.isFinite(Number(r.product_id)) ? { product_id: Number(r.product_id) } : {}),
      ...(Number.isFinite(Number(r.inkoop_ex)) && r.inkoop_ex !== null && r.inkoop_ex !== '' ? { inkoop_ex: Number(r.inkoop_ex) } : {}),
    }))
  await zetInstelling(BATTERIJ_STANDAARD_SLEUTEL, { batterij: b, regels })
  return NextResponse.json({ ok: true })
}

export async function DELETE() {
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  if (!isEigenaar(rolUitSessie(session))) return NextResponse.json({ error: 'Alleen de eigenaar' }, { status: 403 })
  await zetInstelling(BATTERIJ_STANDAARD_SLEUTEL, null)
  return NextResponse.json({ ok: true })
}
