import { NextRequest, NextResponse } from 'next/server'
import { vereisEigenaar } from '@/lib/autorisatie'
import { leesJson, keuze, parseId, ValidatieFout, validatieAntwoord } from '@/lib/validatie'
import { zetActief, geefNieuwStartwachtwoord } from '@/lib/gebruikers'

export const dynamic = 'force-dynamic'

// PATCH /api/gebruikers/[id] — { actie: 'deactiveren' | 'activeren' | 'nieuw-wachtwoord' } (alleen eigenaar)
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const a = await vereisEigenaar()
  if ('fout' in a) return a.fout
  const id = parseId((await params).id)
  if (!id) return NextResponse.json({ error: 'Niet gevonden' }, { status: 404 })
  const body = await leesJson(req, { maxBytes: 2_000 })
  if (!body.ok) return body.antwoord
  try {
    const actie = keuze(body.data.actie, ['deactiveren', 'activeren', 'nieuw-wachtwoord'] as const, { veld: 'Actie' })
    if (actie === 'nieuw-wachtwoord') {
      const r = await geefNieuwStartwachtwoord(id)
      if ('fout' in r) return NextResponse.json({ error: r.fout }, { status: 400 })
      return NextResponse.json(r, { headers: { 'Cache-Control': 'no-store' } })
    }
    // Noodsleutel-/oude sessie heeft geen gebruiker_id: dan kan de laatste-eigenaar-check het nog steeds tegenhouden
    const r = await zetActief(id, actie === 'activeren', a.sessie.gebruiker_id)
    if ('fout' in r) return NextResponse.json({ error: r.fout }, { status: 400 })
    return NextResponse.json({ ok: true })
  } catch (err) {
    if (err instanceof ValidatieFout) return validatieAntwoord(err)
    console.error('[gebruikers] wijzigen mislukt', err)
    return NextResponse.json({ error: 'Er ging iets mis' }, { status: 500 })
  }
}
