/**
 * Foutmeldingen voor API-antwoorden zonder interne details te lekken.
 * Puur bestand (geen server-imports), dus ook bruikbaar in tests.
 *
 * Onze eigen bedrijfsregels gooien een gewone `new Error('Factuur is al definitief')` (of een eigen
 * foutklasse zoals ValidatieFout, TikkieFout, RaboFout) en die melding is bedoeld voor de gebruiker.
 * Database-/driverfouten (NeonDbError, pg DatabaseError: subklassen mét een SQLSTATE-`code`),
 * TypeErrors (bv. 'fetch failed', 'Cannot read properties of undefined') en dergelijke mogen nooit
 * in het antwoord terechtkomen: die worden gelogd en vervangen door een generieke melding.
 *
 *   } catch (err) {
 *     return NextResponse.json({ error: eigenFoutmelding(err, 'Crediteren mislukt', '[crediteren]') }, { status: 409 })
 *   }
 */

/** Namen van onze eigen foutklassen waarvan de melding voor de gebruiker bedoeld is. */
const EIGEN_KLASSEN = new Set(['ValidatieFout', 'TikkieFout', 'RaboFout'])

export const GENERIEKE_FOUT = 'Er ging iets mis'

/** true als dit een door onze eigen code gegooide, voor de gebruiker bedoelde fout lijkt. */
export function isEigenFout(err: unknown): err is Error {
  if (!(err instanceof Error)) return false
  const naam = err.constructor?.name ?? ''
  const gewoon = Object.getPrototypeOf(err) === Error.prototype || EIGEN_KLASSEN.has(naam)
  if (!gewoon) return false
  // Een SQLSTATE-code (5 tekens, bv. '23505') of een driver-veld wijst op een databasefout
  const e = err as Error & { code?: unknown; severity?: unknown; routine?: unknown }
  if (typeof e.code === 'string' && /^[0-9A-Z]{5}$/.test(e.code)) return false
  if (e.severity !== undefined || e.routine !== undefined) return false
  if (!err.message || err.message.length > 500) return false
  return true
}

/**
 * Melding voor in een JSON-antwoord: de eigen melding als het een eigen fout is, anders `standaard`.
 * Een niet-eigen fout wordt altijd gelogd (met `logLabel`).
 */
export function eigenFoutmelding(err: unknown, standaard = GENERIEKE_FOUT, logLabel = '[api]'): string {
  if (isEigenFout(err)) return err.message
  console.error(logLabel, err)
  return standaard
}
