/**
 * Tabel `gebruikers` (lazy DDL) en de sessie-status per gebruiker met een korte cache.
 * Licht bestand (geen bcrypt): wordt ook door proxy.ts gebruikt.
 */
import { sql } from '@/lib/db'

let _tabelOk = false

export async function ensureGebruikersTabel(): Promise<void> {
  if (_tabelOk) return
  await sql`CREATE TABLE IF NOT EXISTS gebruikers (
    id                       SERIAL PRIMARY KEY,
    gebruikersnaam           VARCHAR(100) NOT NULL UNIQUE,
    naam                     VARCHAR(200) NOT NULL DEFAULT '',
    wachtwoord_hash          TEXT NOT NULL,
    rol                      VARCHAR(20) NOT NULL DEFAULT 'meekijk',
    actief                   BOOLEAN NOT NULL DEFAULT TRUE,
    moet_wachtwoord_wijzigen BOOLEAN NOT NULL DEFAULT FALSE,
    sessie_versie            INTEGER NOT NULL DEFAULT 1,
    aangemaakt_op            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    laatst_ingelogd_op       TIMESTAMPTZ,
    wachtwoord_gewijzigd_op  TIMESTAMPTZ
  )`
  // Voor later (2FA/passkeys): nu ongebruikt. Passkeys krijgen een eigen tabel met gebruiker_id.
  await sql`ALTER TABLE gebruikers ADD COLUMN IF NOT EXISTS totp_secret TEXT`
  await sql`ALTER TABLE gebruikers ADD COLUMN IF NOT EXISTS totp_actief BOOLEAN NOT NULL DEFAULT FALSE`
  _tabelOk = true
}

export type SessieStatus = {
  actief: boolean
  sessie_versie: number
  rol: string
  naam: string
  moet_wachtwoord_wijzigen: boolean
}

/** Hoe lang een sessie-status per serverinstantie bewaard blijft. */
export const SESSIE_CACHE_MS = 30_000

const cache = new Map<number, { status: SessieStatus | null; tot: number }>()

export async function gebruikerSessieStatus(id: number): Promise<SessieStatus | null> {
  const nu = Date.now()
  const hit = cache.get(id)
  if (hit && hit.tot > nu) return hit.status
  try {
    await ensureGebruikersTabel()
    const rows = await sql`
      SELECT actief, sessie_versie, rol, naam, moet_wachtwoord_wijzigen FROM gebruikers WHERE id = ${id}
    ` as any[]
    const r = rows[0]
    const status: SessieStatus | null = r
      ? {
          actief: !!r.actief,
          sessie_versie: Number(r.sessie_versie),
          rol: String(r.rol),
          naam: String(r.naam ?? ''),
          moet_wachtwoord_wijzigen: !!r.moet_wachtwoord_wijzigen,
        }
      : null
    cache.set(id, { status, tot: nu + SESSIE_CACHE_MS })
    if (cache.size > 500) cache.clear()
    return status
  } catch (err) {
    // Korte database-hapering: een eerder (verlopen) resultaat is beter dan iedereen uitloggen
    if (hit) return hit.status
    throw err
  }
}

/** Na een wijziging (deactiveren, nieuw wachtwoord): direct opnieuw uit de database lezen. */
export function wisSessieCache(id?: number) {
  if (id === undefined) cache.clear()
  else cache.delete(id)
}
