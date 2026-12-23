/* Test: de ingelogde klant is per test in te stellen via zetTestKlant() (null = geen klantsessie). */
export * from '../../lib/klant-sessie'

let huidig: number | null = null
export function zetTestKlant(id: number | null) { huidig = id }
export async function getKlantSessie(): Promise<number | null> { return huidig }
export async function getKlantSessieFromReq(): Promise<number | null> { return huidig }
