import { sql } from '@/lib/db'

// Losse instellingen van het CRM die Ahmet zelf beheert (sleutel → JSON).
// Lazy aangemaakt, net als de andere tabellen.

let _ensured = false
export async function ensureInstellingenTabel(): Promise<void> {
  if (_ensured) return
  await sql`
    CREATE TABLE IF NOT EXISTS crm_instellingen (
      sleutel TEXT PRIMARY KEY,
      waarde JSONB,
      bijgewerkt_op TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
  _ensured = true
}

export async function leesInstelling<T = any>(sleutel: string): Promise<T | null> {
  await ensureInstellingenTabel()
  const rows = await sql`SELECT waarde FROM crm_instellingen WHERE sleutel = ${sleutel}`
  return (rows[0]?.waarde ?? null) as T | null
}

export async function zetInstelling(sleutel: string, waarde: unknown): Promise<void> {
  await ensureInstellingenTabel()
  await sql`
    INSERT INTO crm_instellingen (sleutel, waarde, bijgewerkt_op)
    VALUES (${sleutel}, ${JSON.stringify(waarde ?? null)}::jsonb, NOW())
    ON CONFLICT (sleutel) DO UPDATE SET waarde = EXCLUDED.waarde, bijgewerkt_op = NOW()
  `
}

/** Sleutel van de standaard omslagfoto voor thuisbatterij-offertes ({ url, alt }). */
export const STANDAARD_OMSLAG = 'offerte_standaard_omslag'
