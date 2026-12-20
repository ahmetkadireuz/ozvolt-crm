import { sql } from '@/lib/db'

/* Verzendlog: elke poging om een offerte, factuur of werkafspraak te mailen (gelukt of mislukt).
   Zo blijft een mislukte mail zichtbaar in de tijdlijn, zonder dat status of "Verstuurd"-tijd verandert. */

export type VerzendSoort = 'offerte' | 'factuur' | 'werkafspraak' | 'mail'

let klaar: Promise<void> | null = null
export function ensureVerzendlog(): Promise<void> {
  if (!klaar) {
    klaar = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS verzendlog (
          id SERIAL PRIMARY KEY,
          soort TEXT NOT NULL,
          ref_id INTEGER,
          kanaal TEXT NOT NULL DEFAULT 'mail',
          ok BOOLEAN NOT NULL,
          ontvanger TEXT,
          fout TEXT,
          op TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )`
      await sql`CREATE INDEX IF NOT EXISTS verzendlog_ref ON verzendlog (soort, ref_id, op DESC)`
    })().catch(err => { klaar = null; throw err })
  }
  return klaar
}

/** Legt een verzendpoging vast. Faalt nooit naar buiten: de log mag het versturen niet breken. */
export async function logVerzending(v: { soort: VerzendSoort; refId: number | null; ok: boolean; ontvanger?: string | null; fout?: string | null; kanaal?: string }) {
  try {
    await ensureVerzendlog()
    await sql`
      INSERT INTO verzendlog (soort, ref_id, kanaal, ok, ontvanger, fout)
      VALUES (${v.soort}, ${v.refId}, ${v.kanaal ?? 'mail'}, ${v.ok}, ${v.ontvanger ?? null}, ${v.fout ? String(v.fout).slice(0, 1000) : null})`
  } catch (err) {
    console.error('[verzendlog]', err)
  }
}

export type VerzendPoging = { soort: VerzendSoort; ref_id: number; ok: boolean; ontvanger: string | null; fout: string | null; op: string }

/** Laatste mislukte pogingen voor één of meer documenten (nieuwste eerst). Lege lijst als de tabel nog niet bestaat. */
export async function mislukteVerzendingen(soort: VerzendSoort, refIds: number[]): Promise<VerzendPoging[]> {
  if (refIds.length === 0) return []
  try {
    const rows = await sql`
      SELECT soort, ref_id, ok, ontvanger, fout, op FROM verzendlog
      WHERE soort = ${soort} AND ref_id = ANY(${refIds}) AND ok = false
      ORDER BY op DESC LIMIT 20`
    return JSON.parse(JSON.stringify(rows))
  } catch {
    return []
  }
}
