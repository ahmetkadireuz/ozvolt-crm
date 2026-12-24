/**
 * Centrale autorisatie-helpers voor API-routes en server actions.
 *
 *   const a = await vereisSchrijven()        // 401 zonder sessie, 403 voor meekijk
 *   if ('fout' in a) return a.fout
 *   a.sessie.gebruiker_id ...
 *
 * In server actions (geen NextResponse): `await vereisSchrijvenActie()` gooit/redirect.
 */
import { NextResponse } from 'next/server'
import { redirect } from 'next/navigation'
import { requireSession, type SessionData } from '@/lib/session'
import { magSchrijven, normaliseerRol, type Rol } from './rollen'

type Ok = { sessie: SessionData & { rol: Rol } }
type Fout = { fout: NextResponse }

const NIET_INGELOGD = () => NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
const GEEN_RECHT = (melding = 'Geen toegang') => NextResponse.json({ error: melding }, { status: 403 })

/** Elke ingelogde CRM-gebruiker (ook meekijk). */
export async function vereisSessie(): Promise<Ok | Fout> {
  const s = await requireSession()
  if (!s) return { fout: NIET_INGELOGD() }
  return { sessie: { ...s, rol: normaliseerRol(s.rol) } }
}

/** Alleen gebruikers die mogen wijzigen (niet meekijk). */
export async function vereisSchrijven(): Promise<Ok | Fout> {
  const a = await vereisSessie()
  if ('fout' in a) return a
  if (!magSchrijven(a.sessie.rol)) return { fout: GEEN_RECHT('Je hebt alleen leesrechten') }
  return a
}

/** Alleen de eigenaar (Instellingen, gebruikersbeheer, beveiliging). */
export async function vereisEigenaar(): Promise<Ok | Fout> {
  const a = await vereisSessie()
  if ('fout' in a) return a
  if (a.sessie.rol !== 'eigenaar') return { fout: GEEN_RECHT('Alleen de eigenaar') }
  return a
}

/** Voor server actions: redirect naar /login zonder sessie, gooit bij meekijk. */
export async function vereisSchrijvenActie(): Promise<SessionData & { rol: Rol }> {
  const s = await requireSession()
  if (!s) redirect('/login')
  const rol = normaliseerRol(s.rol)
  if (!magSchrijven(rol)) throw new Error('Je hebt alleen leesrechten')
  return { ...s, rol }
}

/** Voor pagina's die alleen de eigenaar mag zien. */
export async function vereisEigenaarPagina(): Promise<SessionData & { rol: Rol }> {
  const s = await requireSession()
  if (!s) redirect('/login')
  const rol = normaliseerRol(s.rol)
  if (rol !== 'eigenaar') redirect('/')
  return { ...s, rol }
}
