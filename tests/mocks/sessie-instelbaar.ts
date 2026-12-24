/* Test: de CRM-sessie is per test in te stellen via zetTestSessie() (null = niet ingelogd). */
export * from '../../lib/session'
import type { SessionData } from '../../lib/sessie-kern'

let huidig: SessionData | null = null
export function zetTestSessie(s: SessionData | null) { huidig = s }
export async function getSession(): Promise<SessionData | null> { return huidig }
export async function requireSession(): Promise<SessionData | null> { return huidig?.loggedIn ? huidig : null }
