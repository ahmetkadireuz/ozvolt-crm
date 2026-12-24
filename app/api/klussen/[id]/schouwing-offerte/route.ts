import { NextRequest, NextResponse } from 'next/server'
import { requireSession } from '@/lib/session'
import { rolUitSessie } from '@/lib/producten-shared'
import { vereisSchrijven } from '@/lib/autorisatie'
import { leesJson, parseId } from '@/lib/validatie'
import { SchouwingFout, offerteUitSchouwing, schouwingVoorstel } from '@/lib/schouwing-offerte-server'

export const dynamic = 'force-dynamic'

async function klusIdUit(params: Promise<{ id: string }>) {
  return parseId((await params).id)
}

// GET /api/klussen/[id]/schouwing-offerte — voorstel (actuele prijzen) + stand van de offertes van het project
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const klusId = await klusIdUit(params)
  if (!klusId) return NextResponse.json({ error: 'Ongeldig id' }, { status: 400 })
  const v = await schouwingVoorstel(klusId, rolUitSessie(session))
  if (!v) return NextResponse.json({ error: 'Project niet gevonden' }, { status: 404 })
  return NextResponse.json(v, { headers: { 'Cache-Control': 'no-store' } })
}

/*
 * POST /api/klussen/[id]/schouwing-offerte
 *   { modus: 'nieuw' | 'toevoegen', uit: string[], offerteId?, vervang?, tochApart? }
 * Maakt een concept-offerte uit de schouwing of vult het lopende concept aan; geeft { offerteId, samenvatting }.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const a = await vereisSchrijven() // meekijk: 403
  if ('fout' in a) return a.fout
  const klusId = await klusIdUit(params)
  if (!klusId) return NextResponse.json({ error: 'Ongeldig id' }, { status: 400 })
  const gelezen = await leesJson<Record<string, any>>(req, { maxBytes: 50_000 })
  if (!gelezen.ok) return gelezen.antwoord
  const body = gelezen.data
  if (!body || (body.modus !== 'nieuw' && body.modus !== 'toevoegen')) {
    return NextResponse.json({ error: 'Ongeldige invoer' }, { status: 400 })
  }
  const uit = Array.isArray(body.uit) ? body.uit.filter((x: unknown) => typeof x === 'string' && x.length <= 100).slice(0, 200) : []
  try {
    const r = await offerteUitSchouwing(klusId, {
      modus: body.modus, uit,
      offerteId: parseId(body.offerteId),
      vervang: parseId(body.vervang),
      tochApart: body.tochApart === true,
    })
    return NextResponse.json(r)
  } catch (err) {
    if (err instanceof SchouwingFout) return NextResponse.json({ error: err.message }, { status: err.status })
    console.error('[schouwing-offerte]', err)
    return NextResponse.json({ error: 'Offerte maken mislukt' }, { status: 500 })
  }
}
