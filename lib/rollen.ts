/**
 * Rollen in het CRM. Puur bestand, dus ook bruikbaar in clientcomponenten (menu) en in proxy.ts.
 *  - eigenaar: alles.
 *  - meekijk:  alleen lezen (boekhouder). Ziet ook marges/inkoop, maar niet Instellingen,
 *              gebruikersbeheer, secrets en bot-sleutels. Elke POST/PATCH/PUT/DELETE → 403.
 *  - monteur:  later (ziet dan alleen Vandaag, Projecten en Agenda).
 */
export type Rol = 'eigenaar' | 'meekijk' | 'monteur'

export const ROLLEN: readonly Rol[] = ['eigenaar', 'meekijk', 'monteur']
export const STANDAARD_ROL: Rol = 'eigenaar'

export const ROL_NAMEN: Record<Rol, string> = {
  eigenaar: 'Eigenaar',
  meekijk: 'Meekijk (alleen lezen)',
  monteur: 'Monteur',
}

/**
 * Normaliseert een rol. Ontbrekend (oude sessies van vóór de rollen) → eigenaar.
 * Een ONBEKENDE waarde wordt nooit eigenaar, maar meekijk (minste rechten).
 */
export function normaliseerRol(rol: unknown): Rol {
  if (rol === undefined || rol === null || rol === '') return STANDAARD_ROL
  return rol === 'eigenaar' || rol === 'meekijk' || rol === 'monteur' ? rol : 'meekijk'
}

/**
 * Mag deze rol (of sessie) iets zien/doen dat voor `toegestaan` bedoeld is?
 * Accepteert een rol, of een object met een `rol`-veld (zoals de sessie).
 */
export function heeftRol(wie: Rol | { rol?: Rol | null } | null | undefined, toegestaan: Rol | Rol[]): boolean {
  const rol = normaliseerRol(typeof wie === 'string' ? wie : wie?.rol)
  return (Array.isArray(toegestaan) ? toegestaan : [toegestaan]).includes(rol)
}

/** Mag deze rol gegevens wijzigen? (meekijk nooit) */
export function magSchrijven(rol: unknown): boolean {
  return normaliseerRol(rol) !== 'meekijk'
}

/** Mag deze rol marges en inkoopprijzen zien? (eigenaar en meekijk/boekhouder) */
export function magMargesZien(rol: unknown): boolean {
  const r = normaliseerRol(rol)
  return r === 'eigenaar' || r === 'meekijk'
}

/** Paden die meekijk niet mag lezen (Instellingen, gebruikersbeheer, beveiliging, secrets, bot-sleutels). */
export const MEEKIJK_VERBODEN_PADEN = [
  '/instellingen',
  '/api/instellingen',
  '/api/gebruikers',
  '/api/mail/test',
  '/api/rabo/test',
  '/api/tikkie/test',
  '/api/tikkie/webhook-activeren',
  '/api/push',
  '/api/demo',
] as const

/** Schrijf-verzoeken die meekijk wél mag doen (eigen sessie en eigen wachtwoord). */
export const MEEKIJK_TOEGESTANE_SCHRIJFPADEN = ['/api/auth/logout', '/api/auth/wachtwoord'] as const

function matchPad(pathname: string, p: string) {
  return pathname === p || pathname.startsWith(p + '/')
}

/** Mag meekijk dit pad met deze methode? (centraal gebruikt in proxy.ts) */
export function meekijkMag(pathname: string, method: string): boolean {
  if (MEEKIJK_VERBODEN_PADEN.some(p => matchPad(pathname, p))) return false
  const lezen = method === 'GET' || method === 'HEAD' || method === 'OPTIONS'
  if (lezen) return true
  return MEEKIJK_TOEGESTANE_SCHRIJFPADEN.some(p => matchPad(pathname, p))
}
