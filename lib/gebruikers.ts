/**
 * Gebruikersaccounts: inloggen (met migratie vanaf ADMIN_USER/ADMIN_PASS), beheer en wachtwoorden.
 *
 * Migratie (eerste login na de deploy):
 *  - Staat er nog geen actieve eigenaar in de tabel en klopt de login met ADMIN_USER + ADMIN_PASS_HASH
 *    (of ADMIN_PASS)? Dan wordt de eigenaar aangemaakt met een bcrypt-hash (cost 12) van dat wachtwoord.
 *  - Vanaf dan logt de eigenaar in tegen de database; de env-login werkt alleen nog als noodsleutel
 *    zolang er geen actieve eigenaar is.
 */
import bcrypt from 'bcryptjs'
import { randomInt } from 'node:crypto'
import { sql } from '@/lib/db'
import { ensureGebruikersTabel, wisSessieCache } from './gebruikers-status'
import { gelijkGeheim } from './validatie'
import { normaliseerRol, type Rol } from './rollen'

export { ensureGebruikersTabel }

export const BCRYPT_COST = 12
export const MIN_WACHTWOORD = 12
export const MAX_WACHTWOORD = 200

export type Gebruiker = {
  id: number
  gebruikersnaam: string
  naam: string
  rol: Rol
  actief: boolean
  moet_wachtwoord_wijzigen: boolean
  sessie_versie: number
  aangemaakt_op: string
  laatst_ingelogd_op: string | null
}

/** Gebruikersnaam: kleine letters, zonder spaties rondom. */
export function normaliseerGebruikersnaam(s: unknown): string {
  return String(s ?? '').trim().toLowerCase()
}

export function controleerGebruikersnaam(s: string): string | null {
  if (s.length < 3 || s.length > 50) return 'Gebruikersnaam moet 3 tot 50 tekens zijn'
  if (!/^[a-z0-9._@-]+$/.test(s)) return 'Gebruikersnaam mag alleen letters, cijfers en . _ @ - bevatten'
  return null
}

/** Wachtwoordregel: minimaal 12 tekens (en niet absurd lang). Geeft een foutmelding of null. */
export function controleerWachtwoord(w: unknown): string | null {
  if (typeof w !== 'string') return 'Wachtwoord ontbreekt'
  if (w.length < MIN_WACHTWOORD) return `Het wachtwoord moet minimaal ${MIN_WACHTWOORD} tekens zijn`
  if (w.length > MAX_WACHTWOORD) return `Het wachtwoord mag maximaal ${MAX_WACHTWOORD} tekens zijn`
  return null
}

export function hashWachtwoord(w: string): Promise<string> {
  return bcrypt.hash(w, BCRYPT_COST)
}

/** Eenmalig startwachtwoord (16 tekens, zonder verwarrende tekens zoals 0/O en 1/l). */
export function maakStartwachtwoord(lengte = 16): string {
  const tekens = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let s = ''
  for (let i = 0; i < lengte; i++) s += tekens[randomInt(tekens.length)]
  return s
}

function naarGebruiker(r: any): Gebruiker {
  return {
    id: Number(r.id),
    gebruikersnaam: String(r.gebruikersnaam),
    naam: String(r.naam ?? ''),
    rol: normaliseerRol(r.rol),
    actief: !!r.actief,
    moet_wachtwoord_wijzigen: !!r.moet_wachtwoord_wijzigen,
    sessie_versie: Number(r.sessie_versie),
    aangemaakt_op: r.aangemaakt_op instanceof Date ? r.aangemaakt_op.toISOString() : String(r.aangemaakt_op),
    laatst_ingelogd_op: r.laatst_ingelogd_op
      ? (r.laatst_ingelogd_op instanceof Date ? r.laatst_ingelogd_op.toISOString() : String(r.laatst_ingelogd_op))
      : null,
  }
}

export async function alleGebruikers(): Promise<Gebruiker[]> {
  await ensureGebruikersTabel()
  const rows = await sql`
    SELECT id, gebruikersnaam, naam, rol, actief, moet_wachtwoord_wijzigen, sessie_versie, aangemaakt_op, laatst_ingelogd_op
    FROM gebruikers ORDER BY actief DESC, rol, gebruikersnaam
  ` as any[]
  return rows.map(naarGebruiker)
}

export async function gebruikerOpId(id: number): Promise<Gebruiker | null> {
  await ensureGebruikersTabel()
  const rows = await sql`
    SELECT id, gebruikersnaam, naam, rol, actief, moet_wachtwoord_wijzigen, sessie_versie, aangemaakt_op, laatst_ingelogd_op
    FROM gebruikers WHERE id = ${id}
  ` as any[]
  return rows[0] ? naarGebruiker(rows[0]) : null
}

export async function gebruikerBestaat(gebruikersnaam: string): Promise<boolean> {
  await ensureGebruikersTabel()
  const rows = await sql`SELECT 1 FROM gebruikers WHERE gebruikersnaam = ${normaliseerGebruikersnaam(gebruikersnaam)}` as any[]
  return rows.length > 0
}

async function heeftActieveEigenaar(): Promise<boolean> {
  const rows = await sql`SELECT 1 FROM gebruikers WHERE rol = 'eigenaar' AND actief = TRUE LIMIT 1` as any[]
  return rows.length > 0
}

/* ── Inloggen ─────────────────────────────────────────────────────────── */

export type InlogResultaat =
  | { ok: true; gebruiker: Gebruiker; gemigreerd?: boolean }
  | { ok: true; gebruiker: null; nood: true }
  | { ok: false; reden: 'fout-wachtwoord' | 'onbekende-gebruiker' | 'inactief' | 'ongeldige-invoer'; gebruikerId?: number }

// Vaste hash om de rekentijd gelijk te houden als de gebruiker niet bestaat (geen gebruikersnamen raden via timing)
const DUMMY_HASH = '$2b$12$GBch1J.6b./MEqxq4qwsa.0CNB2ihKDszMFCmMEA4JCckKRv2RXHW'

/** Klopt de login met de env-gegevens (ADMIN_USER + ADMIN_PASS_HASH of ADMIN_PASS)? */
export async function controleerEnvLogin(gebruikersnaam: string, wachtwoord: string): Promise<boolean> {
  const adminUser = normaliseerGebruikersnaam(process.env.ADMIN_USER)
  const adminPassHash = process.env.ADMIN_PASS_HASH ?? ''
  const adminPass = process.env.ADMIN_PASS ?? ''
  if (!adminUser || (!adminPassHash && !adminPass)) {
    await bcrypt.compare(wachtwoord, DUMMY_HASH)
    return false
  }
  const naamKlopt = gelijkGeheim(normaliseerGebruikersnaam(gebruikersnaam), adminUser)
  let wwKlopt: boolean
  if (adminPassHash) wwKlopt = await bcrypt.compare(wachtwoord, adminPassHash)
  else {
    await bcrypt.compare(wachtwoord, DUMMY_HASH) // zelfde rekentijd als met hash
    wwKlopt = gelijkGeheim(wachtwoord, adminPass)
  }
  return naamKlopt && wwKlopt
}

/**
 * Controleert gebruikersnaam + wachtwoord. Maakt bij de eerste login de eigenaar aan (migratie).
 * Gooit alleen bij een databasefout.
 */
export async function authenticeer(gebruikersnaamRuw: string, wachtwoord: string): Promise<InlogResultaat> {
  const gebruikersnaam = normaliseerGebruikersnaam(gebruikersnaamRuw)
  if (!gebruikersnaam || gebruikersnaam.length > 100 || typeof wachtwoord !== 'string' || !wachtwoord || wachtwoord.length > MAX_WACHTWOORD) {
    await bcrypt.compare('x', DUMMY_HASH)
    return { ok: false, reden: 'ongeldige-invoer' }
  }

  await ensureGebruikersTabel()
  const rows = await sql`SELECT * FROM gebruikers WHERE gebruikersnaam = ${gebruikersnaam}` as any[]
  const rij = rows[0]

  if (rij) {
    const klopt = await bcrypt.compare(wachtwoord, String(rij.wachtwoord_hash))
    if (!klopt) return { ok: false, reden: 'fout-wachtwoord', gebruikerId: Number(rij.id) }
    if (!rij.actief) return { ok: false, reden: 'inactief', gebruikerId: Number(rij.id) }
    return { ok: true, gebruiker: naarGebruiker(rij) }
  }

  // Geen gebruiker met deze naam. Noodpad/migratie alleen zolang er geen actieve eigenaar is.
  if (await heeftActieveEigenaar()) {
    await bcrypt.compare(wachtwoord, DUMMY_HASH)
    return { ok: false, reden: 'onbekende-gebruiker' }
  }
  if (!(await controleerEnvLogin(gebruikersnaam, wachtwoord))) return { ok: false, reden: 'onbekende-gebruiker' }

  // Migratie: eigenaar aanmaken met een bcrypt-hash van dit wachtwoord
  const hash = await hashWachtwoord(wachtwoord)
  const naam = (process.env.ADMIN_NAAM ?? '').trim().slice(0, 200) || gebruikersnaam
  await sql`
    INSERT INTO gebruikers (gebruikersnaam, naam, wachtwoord_hash, rol, actief, wachtwoord_gewijzigd_op)
    VALUES (${gebruikersnaam}, ${naam}, ${hash}, 'eigenaar', TRUE, NOW())
    ON CONFLICT (gebruikersnaam) DO NOTHING
  `
  const nieuw = await sql`SELECT * FROM gebruikers WHERE gebruikersnaam = ${gebruikersnaam}` as any[]
  if (nieuw[0] && nieuw[0].actief && nieuw[0].rol === 'eigenaar') {
    return { ok: true, gebruiker: naarGebruiker(nieuw[0]), gemigreerd: true }
  }
  // Bestond al (gelijktijdige login) maar is geen actieve eigenaar: noodsleutel-sessie
  return { ok: true, gebruiker: null, nood: true }
}

export async function registreerLogin(id: number): Promise<void> {
  await sql`UPDATE gebruikers SET laatst_ingelogd_op = NOW() WHERE id = ${id}`
}

/* ── Beheer (alleen eigenaar; de route controleert dat) ───────────────── */

export async function maakGebruiker(p: { gebruikersnaam: string; naam: string; rol: Rol }): Promise<{ gebruiker: Gebruiker; startwachtwoord: string } | { fout: string }> {
  await ensureGebruikersTabel()
  const gebruikersnaam = normaliseerGebruikersnaam(p.gebruikersnaam)
  const fout = controleerGebruikersnaam(gebruikersnaam)
  if (fout) return { fout }
  if (await gebruikerBestaat(gebruikersnaam)) return { fout: 'Deze gebruikersnaam bestaat al' }
  const startwachtwoord = maakStartwachtwoord()
  const hash = await hashWachtwoord(startwachtwoord)
  const rows = await sql`
    INSERT INTO gebruikers (gebruikersnaam, naam, wachtwoord_hash, rol, actief, moet_wachtwoord_wijzigen)
    VALUES (${gebruikersnaam}, ${p.naam}, ${hash}, ${p.rol}, TRUE, TRUE)
    ON CONFLICT (gebruikersnaam) DO NOTHING
    RETURNING id
  ` as any[]
  if (!rows[0]) return { fout: 'Deze gebruikersnaam bestaat al' }
  const g = await gebruikerOpId(Number(rows[0].id))
  return { gebruiker: g!, startwachtwoord }
}

/** Deactiveren/activeren. Verhoogt de sessie-versie: alle sessies van die gebruiker vervallen. */
export async function zetActief(id: number, actief: boolean, doorId: number | undefined): Promise<{ ok: true } | { fout: string }> {
  await ensureGebruikersTabel()
  const g = await gebruikerOpId(id)
  if (!g) return { fout: 'Gebruiker niet gevonden' }
  if (!actief && doorId !== undefined && id === doorId) return { fout: 'Je kunt jezelf niet deactiveren' }
  if (!actief && g.rol === 'eigenaar') {
    const rows = await sql`SELECT COUNT(*)::int AS n FROM gebruikers WHERE rol = 'eigenaar' AND actief = TRUE AND id <> ${id}` as any[]
    if ((rows[0]?.n ?? 0) < 1) return { fout: 'De laatste actieve eigenaar kan niet gedeactiveerd worden' }
  }
  await sql`UPDATE gebruikers SET actief = ${actief}, sessie_versie = sessie_versie + 1 WHERE id = ${id}`
  wisSessieCache(id)
  return { ok: true }
}

/** Nieuw startwachtwoord (eenmalig zichtbaar). Alle sessies van die gebruiker vervallen. */
export async function geefNieuwStartwachtwoord(id: number): Promise<{ startwachtwoord: string } | { fout: string }> {
  await ensureGebruikersTabel()
  const g = await gebruikerOpId(id)
  if (!g) return { fout: 'Gebruiker niet gevonden' }
  const startwachtwoord = maakStartwachtwoord()
  const hash = await hashWachtwoord(startwachtwoord)
  await sql`
    UPDATE gebruikers SET wachtwoord_hash = ${hash}, moet_wachtwoord_wijzigen = TRUE,
      sessie_versie = sessie_versie + 1, wachtwoord_gewijzigd_op = NOW()
    WHERE id = ${id}
  `
  wisSessieCache(id)
  return { startwachtwoord }
}

/**
 * Eigen wachtwoord wijzigen. Controleert het huidige wachtwoord; verhoogt de sessie-versie
 * (andere sessies vervallen). Geeft de nieuwe gebruiker terug, zodat de route een nieuwe sessie kan zetten.
 */
export async function wijzigEigenWachtwoord(id: number, huidig: string, nieuw: string): Promise<{ gebruiker: Gebruiker } | { fout: string }> {
  await ensureGebruikersTabel()
  const fout = controleerWachtwoord(nieuw)
  if (fout) return { fout }
  const rows = await sql`SELECT wachtwoord_hash, actief FROM gebruikers WHERE id = ${id}` as any[]
  if (!rows[0] || !rows[0].actief) return { fout: 'Gebruiker niet gevonden' }
  if (typeof huidig !== 'string' || huidig.length > MAX_WACHTWOORD || !(await bcrypt.compare(huidig, String(rows[0].wachtwoord_hash)))) {
    return { fout: 'Het huidige wachtwoord klopt niet' }
  }
  if (await bcrypt.compare(nieuw, String(rows[0].wachtwoord_hash))) {
    return { fout: 'Kies een ander wachtwoord dan het huidige' }
  }
  const hash = await hashWachtwoord(nieuw)
  await sql`
    UPDATE gebruikers SET wachtwoord_hash = ${hash}, moet_wachtwoord_wijzigen = FALSE,
      sessie_versie = sessie_versie + 1, wachtwoord_gewijzigd_op = NOW()
    WHERE id = ${id}
  `
  wisSessieCache(id)
  const g = await gebruikerOpId(id)
  return { gebruiker: g! }
}
