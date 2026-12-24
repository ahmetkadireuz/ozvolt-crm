import { NextRequest, NextResponse } from 'next/server'
import { vereisSchrijven } from '@/lib/autorisatie'
import { leesJson } from '@/lib/validatie'
import { OPVOLG_SOORTEN, stelUit } from '@/lib/opvolgen'
import type { OpvolgSoort } from '@/lib/opvolgen-teksten'

// POST /api/vandaag/uitstellen { soort, id } — "Later": item op Vandaag (Opvolgen) 3 dagen verbergen.
export async function POST(req: NextRequest) {
  const a = await vereisSchrijven() // meekijk: 403
  if ('fout' in a) return a.fout
  const gelezen = await leesJson<Record<string, unknown>>(req, { maxBytes: 2_000 })
  if (!gelezen.ok) return gelezen.antwoord
  const body = gelezen.data as Record<string, any>
  const soort = String(body?.soort ?? '') as OpvolgSoort
  const id = Number(body?.id)
  if (!OPVOLG_SOORTEN.includes(soort) || !Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: 'Ongeldig item' }, { status: 400 })
  }
  try {
    const tot = await stelUit(soort, id)
    return NextResponse.json({ ok: true, tot })
  } catch (err) {
    console.error('[vandaag/uitstellen]', err)
    return NextResponse.json({ error: 'Uitstellen mislukt' }, { status: 500 })
  }
}
