import { NextRequest, NextResponse } from 'next/server'
import { vereisEigenaar } from '@/lib/autorisatie'
import { leesJson, tekst, keuze, ValidatieFout, validatieAntwoord } from '@/lib/validatie'
import { alleGebruikers, maakGebruiker } from '@/lib/gebruikers'

export const dynamic = 'force-dynamic'

// GET /api/gebruikers — alle gebruikers (alleen eigenaar; nooit de hash)
export async function GET() {
  const a = await vereisEigenaar()
  if ('fout' in a) return a.fout
  try {
    return NextResponse.json({ gebruikers: await alleGebruikers() }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[gebruikers] ophalen mislukt', err)
    return NextResponse.json({ error: 'Er ging iets mis' }, { status: 500 })
  }
}

// POST /api/gebruikers — nieuwe gebruiker met eenmalig startwachtwoord (één keer in het antwoord)
export async function POST(req: NextRequest) {
  const a = await vereisEigenaar()
  if ('fout' in a) return a.fout
  const body = await leesJson(req, { maxBytes: 5_000 })
  if (!body.ok) return body.antwoord
  try {
    const gebruikersnaam = tekst(body.data.gebruikersnaam, { veld: 'Gebruikersnaam', max: 50, verplicht: true })
    const naam = tekst(body.data.naam, { veld: 'Naam', max: 200, verplicht: true })
    const rol = keuze(body.data.rol, ['eigenaar', 'meekijk'] as const, { veld: 'Rol' })
    const r = await maakGebruiker({ gebruikersnaam, naam, rol })
    if ('fout' in r) return NextResponse.json({ error: r.fout }, { status: 400 })
    return NextResponse.json(r, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    if (err instanceof ValidatieFout) return validatieAntwoord(err)
    console.error('[gebruikers] aanmaken mislukt', err)
    return NextResponse.json({ error: 'Er ging iets mis' }, { status: 500 })
  }
}
