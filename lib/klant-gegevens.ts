import { sql } from '@/lib/db'
import { maakKlantBlok, type KlantBlok, type KlantVelden } from '@/lib/klant-zakelijk'

/* Lazy migratie + ophalen van zakelijke klantgegevens (zie lib/klant-zakelijk.ts). */

let _ensured = false

export async function ensureKlantKolommen(): Promise<void> {
  if (_ensured) return
  try {
    const ok = await sql`
      SELECT COUNT(*)::int AS n FROM information_schema.columns
      WHERE table_name = 'klanten'
        AND column_name IN ('kvk_nummer', 'btw_nummer', 'contactpersoon', 'adres', 'postcode', 'plaats', 'status_notitie')
    `
    if (ok[0]?.n === 7) { _ensured = true; return }
  } catch { /* val terug op de ALTERs */ }
  await sql`ALTER TABLE klanten ADD COLUMN IF NOT EXISTS kvk_nummer VARCHAR(20)`
  await sql`ALTER TABLE klanten ADD COLUMN IF NOT EXISTS btw_nummer VARCHAR(20)`
  await sql`ALTER TABLE klanten ADD COLUMN IF NOT EXISTS contactpersoon VARCHAR(255)`
  await sql`ALTER TABLE klanten ADD COLUMN IF NOT EXISTS adres VARCHAR(255)`
  await sql`ALTER TABLE klanten ADD COLUMN IF NOT EXISTS postcode VARCHAR(10)`
  await sql`ALTER TABLE klanten ADD COLUMN IF NOT EXISTS plaats VARCHAR(100)`
  await sql`ALTER TABLE klanten ADD COLUMN IF NOT EXISTS status_notitie TEXT`
  _ensured = true
}

/** Klantvelden (incl. zakelijke) of null. Faalt nooit hard: bij een fout null. */
export async function haalKlantVelden(klantId: number | null | undefined): Promise<KlantVelden | null> {
  if (!klantId) return null
  try {
    await ensureKlantKolommen()
    const rows = await sql`
      SELECT naam, type, locatie, adres, postcode, plaats, kvk_nummer, btw_nummer, contactpersoon
      FROM klanten WHERE id = ${klantId}
    `
    return (rows[0] as KlantVelden) ?? null
  } catch (err) {
    console.error('[klant-gegevens] ophalen mislukt:', err)
    return null
  }
}

/** Adresblok voor offerte/factuur. */
export async function haalKlantBlok(klantId: number | null | undefined, naamFallback?: string | null): Promise<KlantBlok> {
  return maakKlantBlok(await haalKlantVelden(klantId), naamFallback)
}
