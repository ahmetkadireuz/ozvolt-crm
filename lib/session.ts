import { cookies } from 'next/headers'
import { type Rol, heeftRol } from './rollen'
import {
  SESSIE_COOKIE, SESSIE_UREN, maakSessieToken, controleerSessieToken, type SessionData,
} from './sessie-kern'

export type { Rol, SessionData }
export { heeftRol }

export async function createSession(data: SessionData) {
  const token = await maakSessieToken(data)
  const cookieStore = await cookies()
  cookieStore.set(SESSIE_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 60 * 60 * SESSIE_UREN,
    path: '/',
  })
}

/**
 * Huidige sessie, of null. Controleert de handtekening, de vervaltijd en — bij een
 * gebruikersaccount — of de gebruiker nog actief is en de sessie-versie klopt (korte cache).
 */
export async function getSession(): Promise<SessionData | null> {
  try {
    const cookieStore = await cookies()
    return await controleerSessieToken(cookieStore.get(SESSIE_COOKIE)?.value)
  } catch {
    return null
  }
}

export async function deleteSession() {
  const cookieStore = await cookies()
  cookieStore.delete(SESSIE_COOKIE)
}

export async function requireSession() {
  const session = await getSession()
  if (!session?.loggedIn) return null
  return session
}
