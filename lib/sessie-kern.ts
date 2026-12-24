/**
 * Kern van de CRM-sessie: JWT maken/controleren en de sessie-versie in de database nakijken.
 * Zonder next/headers, zodat proxy.ts en lib/session.ts dezelfde controle gebruiken.
 *
 * JWT (HS256, 8 uur, SESSION_SECRET):
 *   { loggedIn, user, naam?, rol, gebruiker_id?, sessie_versie?, wijzigen? }
 *
 * - Met gebruiker_id: de gebruiker moet actief zijn en `sessie_versie` moet gelijk zijn aan die
 *   in de database (deactiveren of een nieuw wachtwoord verhoogt de versie → alle sessies vervallen).
 *   Rol en "moet wachtwoord wijzigen" komen dan uit de database (korte cache).
 * - Zonder gebruiker_id (sessies van vóór de gebruikersaccounts, of de noodsleutel): eigenaar,
 *   tot de JWT verloopt.
 */
import { SignJWT, jwtVerify } from 'jose'
import { normaliseerRol, type Rol } from './rollen'
import { gebruikerSessieStatus, type SessieStatus } from './gebruikers-status'

export const SESSIE_COOKIE = 'ozvolt_crm_session'
export const SESSIE_UREN = 8

export type SessionData = {
  loggedIn: boolean
  /** Gebruikersnaam */
  user: string
  /** Weergavenaam */
  naam?: string
  /** Rol van de ingelogde gebruiker. Ontbreekt bij oude sessies = 'eigenaar'. */
  rol?: Rol
  /** Id in de tabel gebruikers. Ontbreekt bij oude sessies en de noodsleutel. */
  gebruiker_id?: number
  sessie_versie?: number
  /** Moet eerst een eigen wachtwoord kiezen (startwachtwoord). */
  wijzigen?: boolean
}

export function sessieGeheim(): Uint8Array {
  const s = process.env.SESSION_SECRET
  if (!s) {
    if (process.env.NODE_ENV === 'production') throw new Error('SESSION_SECRET is niet ingesteld')
    return new TextEncoder().encode('dev-secret-change-in-production-min-32-chars!!')
  }
  return new TextEncoder().encode(s)
}

export async function maakSessieToken(data: SessionData): Promise<string> {
  const payload: Record<string, unknown> = { loggedIn: true, user: data.user, rol: normaliseerRol(data.rol) }
  if (data.naam) payload.naam = data.naam
  if (data.gebruiker_id) {
    payload.gebruiker_id = data.gebruiker_id
    payload.sessie_versie = data.sessie_versie ?? 1
  }
  if (data.wijzigen) payload.wijzigen = true
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${SESSIE_UREN}h`)
    .sign(sessieGeheim())
}

/** Alleen de handtekening en de vervaltijd (geen database). */
export async function leesSessieToken(token: string | undefined | null): Promise<SessionData | null> {
  if (!token) return null
  try {
    const { payload } = await jwtVerify(token, sessieGeheim(), { algorithms: ['HS256'] })
    if (payload.loggedIn !== true) return null
    const s = payload as unknown as SessionData
    return {
      loggedIn: true,
      user: typeof s.user === 'string' ? s.user : '',
      naam: typeof s.naam === 'string' ? s.naam : undefined,
      rol: normaliseerRol(s.rol),
      gebruiker_id: typeof s.gebruiker_id === 'number' ? s.gebruiker_id : undefined,
      sessie_versie: typeof s.sessie_versie === 'number' ? s.sessie_versie : undefined,
      wijzigen: s.wijzigen === true,
    }
  } catch {
    return null
  }
}

/**
 * Handtekening + vervaltijd + (bij een gebruikersaccount) de database-status.
 * `statusOphalen` is te vervangen in tests.
 */
export async function controleerSessieToken(
  token: string | undefined | null,
  statusOphalen: (id: number) => Promise<SessieStatus | null> = gebruikerSessieStatus,
): Promise<SessionData | null> {
  const s = await leesSessieToken(token)
  if (!s) return null
  if (!s.gebruiker_id) return s // oude sessie / noodsleutel: eigenaar tot de JWT verloopt
  let status: SessieStatus | null
  try {
    status = await statusOphalen(s.gebruiker_id)
  } catch (err) {
    // Database onbereikbaar (bv. Neon-storing): een geldig ondertekende, niet verlopen JWT van de
    // EIGENAAR blijft werken (fail-open), zodat Ahmet niet buitengesloten wordt. Alleen bij een
    // databasefout; een versie-mismatch of gedeactiveerd account hieronder weigert altijd.
    // Andere rollen (meekijk) worden bij een storing geweigerd (fail-closed).
    if (s.rol === 'eigenaar') {
      console.error('[sessie] status ophalen mislukt, eigenaar-sessie toegelaten op de JWT (fail-open)', err)
      return s
    }
    console.error('[sessie] status ophalen mislukt, sessie geweigerd', err)
    return null
  }
  if (!status || !status.actief || status.sessie_versie !== s.sessie_versie) return null
  return { ...s, rol: normaliseerRol(status.rol), naam: status.naam || s.naam, wijzigen: status.moet_wachtwoord_wijzigen }
}
