import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { requireSession } from '@/lib/session'
import { ensureProductenTabel, isEigenaar, regelVoorRol, rolUitSessie } from '@/lib/producten'
import { leesInstelling, zetInstelling } from '@/lib/instellingen'
import { leesBatterij } from '@/lib/thuisbatterij'

export const dynamic = 'force-dynamic'

const SLEUTEL = 'batterij_standaard'

// Standaard voor een thuisbatterij-offerte: het blok "Thuisbatterij" plus de offerteregels.
// GET geeft de opgeslagen standaard, of anders een startversie uit de productlijst
// (AlphaESS SMILE-G3-T10 + 3 × 9,3 kWh + installatiepakket).

type Standaard = { batterij: any; regels: any[]; bron: 'opgeslagen' | 'start' }

async function startStandaard(): Promise<Standaard | null> {
  await ensureProductenTabel()
  const rows = await sql`SELECT * FROM producten WHERE seed_sleutel IN
    ('alphaess-smile-g3-t10', 'alphaess-smile-g3', 'installatiepakket-thuisbatterij') AND actief = TRUE`
  const p = (k: string) => rows.find((r: any) => r.seed_sleutel === k)
  const omv = p('alphaess-smile-g3-t10'), mod = p('alphaess-smile-g3'), inst = p('installatiepakket-thuisbatterij')
  if (!omv && !mod) return null
  const regel = (r: any, aantal: number) => ({
    omschrijving: r.omschrijving || [r.merk, r.model].filter(Boolean).join(' '),
    beschrijving: '', aantal, prijs: Number(r.verkoopprijs_ex ?? 0), btw: Number(r.btw_pct ?? 21), product_id: Number(r.id),
    ...(r.inkoopprijs_ex !== null && r.inkoopprijs_ex !== undefined ? { inkoop_ex: Number(r.inkoopprijs_ex) } : {}),
  })
  return {
    bron: 'start',
    regels: [omv && regel(omv, 1), mod && regel(mod, 3), inst && regel(inst, 1)].filter(Boolean),
    batterij: {
      omvormer_id: omv ? Number(omv.id) : null,
      module_id: mod ? Number(mod.id) : null,
      modules: 3,
      aanvraag: 'Thuisbatterij bij bestaande zonnepanelen',
      aansluiting: '3-fase',
      rekenvoorbeeld: { aan: true, laad1: 0.10, lever1: 0.34, kwh1: 10, laad2: 0.06, lever2: 0.30, kwh2: 6 },
      noodstroom: { stand: 'optie' },
      // Btw-teruggaaf staat uit: een particulier krijgt de btw op een thuisbatterij in principe niet terug
      btw: { aan: false },
    },
  }
}

export async function GET() {
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const rol = rolUitSessie(session)
  const opgeslagen = await leesInstelling<Omit<Standaard, 'bron'>>(SLEUTEL)
  const s: Standaard | null = opgeslagen?.batterij ? { ...opgeslagen, bron: 'opgeslagen' } : await startStandaard()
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
  await zetInstelling(SLEUTEL, { batterij: b, regels })
  return NextResponse.json({ ok: true })
}

export async function DELETE() {
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  if (!isEigenaar(rolUitSessie(session))) return NextResponse.json({ error: 'Alleen de eigenaar' }, { status: 403 })
  await zetInstelling(SLEUTEL, null)
  return NextResponse.json({ ok: true })
}
