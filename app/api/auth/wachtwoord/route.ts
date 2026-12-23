import { NextRequest, NextResponse } from 'next/server'
import { vereisSessie } from '@/lib/autorisatie'
import { leesJson } from '@/lib/validatie'
import { wijzigEigenWachtwoord, MAX_WACHTWOORD } from '@/lib/gebruikers'
import { SESSIE_COOKIE, SESSIE_UREN, maakSessieToken } from '@/lib/sessie-kern'

export const dynamic = 'force-dynamic'

// POST /api/auth/wachtwoord — eigen wachtwoord wijzigen (iedere ingelogde gebruiker, ook meekijk)
export async function POST(req: NextRequest) {
  const a = await vereisSessie()
  if ('fout' in a) return a.fout
  const s = a.sessie
  if (!s.gebruiker_id) {
    return NextResponse.json({ error: 'Log opnieuw in om je wachtwoord te wijzigen (deze sessie is van vóór de gebruikersaccounts).' }, { status: 400 })
  }
  const body = await leesJson<{ huidig?: unknown; nieuw?: unknown; herhaal?: unknown }>(req, { maxBytes: 5_000 })
  if (!body.ok) return body.antwoord
  const { huidig, nieuw, herhaal } = body.data
  if (typeof huidig !== 'string' || typeof nieuw !== 'string' || huidig.length > MAX_WACHTWOORD) {
    return NextResponse.json({ error: 'Vul alle velden in' }, { status: 400 })
  }
  if (herhaal !== undefined && herhaal !== nieuw) {
    return NextResponse.json({ error: 'De twee nieuwe wachtwoorden zijn niet gelijk' }, { status: 400 })
  }
  try {
    const r = await wijzigEigenWachtwoord(s.gebruiker_id, huidig, nieuw)
    if ('fout' in r) return NextResponse.json({ error: r.fout }, { status: 400 })
    const g = r.gebruiker
    // Andere sessies zijn vervallen (nieuwe sessie-versie); deze sessie krijgt een nieuw token
    const res = NextResponse.json({ ok: true })
    res.cookies.set(SESSIE_COOKIE, await maakSessieToken({
      loggedIn: true, user: g.gebruikersnaam, naam: g.naam, rol: g.rol,
      gebruiker_id: g.id, sessie_versie: g.sessie_versie, wijzigen: false,
    }), { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', maxAge: 60 * 60 * SESSIE_UREN, path: '/' })
    return res
  } catch (err) {
    console.error('[wachtwoord] wijzigen mislukt', err)
    return NextResponse.json({ error: 'Er ging iets mis' }, { status: 500 })
  }
}
