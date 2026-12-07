/**
 * Rollen in het CRM. Nu alleen `eigenaar`; later komt `monteur` erbij
 * (die ziet alleen Vandaag, Projecten en Agenda). Puur bestand, dus ook
 * bruikbaar in clientcomponenten zoals het menu.
 */
export type Rol = 'eigenaar' | 'monteur'

export const STANDAARD_ROL: Rol = 'eigenaar'

/** Normaliseert een onbekende/ontbrekende rol naar de standaardrol. */
export function normaliseerRol(rol: unknown): Rol {
  return rol === 'monteur' || rol === 'eigenaar' ? rol : STANDAARD_ROL
}

/**
 * Mag deze rol (of sessie) iets zien/doen dat voor `toegestaan` bedoeld is?
 * Accepteert een rol, of een object met een `rol`-veld (zoals de sessie).
 */
export function heeftRol(wie: Rol | { rol?: Rol | null } | null | undefined, toegestaan: Rol | Rol[]): boolean {
  const rol = normaliseerRol(typeof wie === 'string' ? wie : wie?.rol)
  return (Array.isArray(toegestaan) ? toegestaan : [toegestaan]).includes(rol)
}
