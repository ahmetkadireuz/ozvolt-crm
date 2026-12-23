/**
 * Inlogbeveiliging: rate limit in de database, loginlog en pushmeldingen.
 *
 * Rate limit (tabel login_pogingen):
 *  - max. 5 mislukte pogingen per gebruikersnaam per 15 minuten;
 *  - max. 20 mislukte pogingen per IP per 15 minuten;
 *  - daarna 15 minuten geblokkeerd (gerekend vanaf de poging waarmee de limiet werd bereikt).
 *  Een gelukte login wist de teller van die sleutel. Een browser die eerder succesvol als deze
 *  gebruiker inlogde (bekend apparaat_id) telt niet mee voor de gebruikersnaam-limiet, zodat een
 *  aanvaller die de gebruikersnaam kent Ahmet niet kan buitensluiten.
 *  Is de database onbereikbaar, dan valt de limiet terug op het geheugen (lib/security.ts).
 */
import { randomBytes } from 'node:crypto'
import { sql } from '@/lib/db'
import { checkLoginAttempts, recordLoginFailure, clearLoginAttempts } from './security'

export const LIMIET_GEBRUIKER = 5
export const LIMIET_IP = 20
export const VENSTER_MS = 15 * 60 * 1000
export const BLOKKADE_MS = 15 * 60 * 1000

export const APPARAAT_COOKIE = 'ozvolt_apparaat'
export const APPARAAT_MAX_AGE = 60 * 60 * 24 * 400 // ~13 maanden (maximum van browsers)

let _tabellenOk = false
export async function ensureLoginTabellen(): Promise<void> {
  if (_tabellenOk) return
  await sql`CREATE TABLE IF NOT EXISTS login_pogingen (
    id       BIGSERIAL PRIMARY KEY,
    sleutel  VARCHAR(300) NOT NULL,
    tijdstip TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    gelukt   BOOLEAN NOT NULL DEFAULT FALSE
  )`
  await sql`CREATE INDEX IF NOT EXISTS login_pogingen_sleutel_tijd ON login_pogingen (sleutel, tijdstip DESC)`
  await sql`CREATE TABLE IF NOT EXISTS login_log (
    id             BIGSERIAL PRIMARY KEY,
    gebruiker_id   INTEGER,
    gebruikersnaam VARCHAR(100),
    ip             VARCHAR(64),
    user_agent     VARCHAR(500),
    apparaat_id    VARCHAR(64),
    gelukt         BOOLEAN NOT NULL DEFAULT FALSE,
    reden          VARCHAR(60),
    tijdstip       TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`
  await sql`CREATE INDEX IF NOT EXISTS login_log_tijdstip ON login_log (tijdstip DESC)`
  await sql`CREATE INDEX IF NOT EXISTS login_log_apparaat ON login_log (gebruiker_id, apparaat_id) WHERE gelukt`
  _tabellenOk = true
}

/* ── Rate limit ────────────────────────────────────────────────────────── */

export type Poging = { tijdstip: Date; gelukt: boolean }

/**
 * Puur: tot wanneer is deze sleutel geblokkeerd (of null)?
 * Alleen mislukte pogingen ná de laatste gelukte tellen. Wordt binnen 15 minuten de limiet
 * bereikt, dan is de sleutel 15 minuten geblokkeerd vanaf die poging.
 */
export function berekenBlokkade(pogingen: Poging[], limiet: number, nu: number = Date.now()): Date | null {
  const gesorteerd = [...pogingen].sort((a, b) => a.tijdstip.getTime() - b.tijdstip.getTime())
  let laatsteSucces = -Infinity
  for (const p of gesorteerd) if (p.gelukt) laatsteSucces = p.tijdstip.getTime()
  const fouten = gesorteerd.filter(p => !p.gelukt && p.tijdstip.getTime() > laatsteSucces).map(p => p.tijdstip.getTime())
  let tot = -Infinity
  for (let i = 0; i < fouten.length; i++) {
    const t = fouten[i]
    // aantal fouten in (t - venster, t]
    let n = 0
    for (let j = i; j >= 0 && fouten[j] > t - VENSTER_MS; j--) n++
    if (n >= limiet) tot = Math.max(tot, t + BLOKKADE_MS)
  }
  return tot > nu ? new Date(tot) : null
}

async function pogingenVoor(sleutel: string): Promise<Poging[]> {
  const rows = await sql`
    SELECT tijdstip, gelukt FROM login_pogingen
    WHERE sleutel = ${sleutel} AND tijdstip > NOW() - INTERVAL '30 minutes'
    ORDER BY tijdstip DESC LIMIT 500
  ` as any[]
  return rows.map(r => ({ tijdstip: new Date(r.tijdstip), gelukt: !!r.gelukt }))
}

export const sleutelIp = (ip: string, soort: 'crm' | 'klant' = 'crm') => `${soort === 'klant' ? 'klant-ip' : 'ip'}:${ip}`.slice(0, 300)
export const sleutelGebruiker = (gebruikersnaam: string) => `gebruiker:${gebruikersnaam}`.slice(0, 300)

/** Heeft deze browser eerder succesvol als deze gebruiker ingelogd? */
export async function isBekendApparaat(gebruikersnaam: string, apparaatId: string | null): Promise<boolean> {
  if (!apparaatId || !gebruikersnaam) return false
  const rows = await sql`
    SELECT 1 FROM login_log WHERE gelukt AND apparaat_id = ${apparaatId} AND gebruikersnaam = ${gebruikersnaam} LIMIT 1
  ` as any[]
  return rows.length > 0
}

export type Blokkade = { geblokkeerd: false } | { geblokkeerd: true; tot: Date; door: 'ip' | 'gebruiker' }

/** Controleert de IP- en (optioneel) gebruikersnaam-limiet. Gooit nooit. */
export async function controleerBlokkade(p: {
  ip: string
  gebruikersnaam?: string
  apparaatId?: string | null
  soort?: 'crm' | 'klant'
}): Promise<Blokkade> {
  try {
    await ensureLoginTabellen()
    const ipTot = berekenBlokkade(await pogingenVoor(sleutelIp(p.ip, p.soort)), LIMIET_IP)
    if (ipTot) return { geblokkeerd: true, tot: ipTot, door: 'ip' }
    if (p.gebruikersnaam) {
      const gTot = berekenBlokkade(await pogingenVoor(sleutelGebruiker(p.gebruikersnaam)), LIMIET_GEBRUIKER)
      if (gTot && !(await isBekendApparaat(p.gebruikersnaam, p.apparaatId ?? null))) {
        return { geblokkeerd: true, tot: gTot, door: 'gebruiker' }
      }
    }
    return { geblokkeerd: false }
  } catch (err) {
    console.error('[login] rate limit (database) mislukt, terugval op geheugen', err)
    const c = checkLoginAttempts(`${p.soort ?? 'crm'}:${p.ip}`)
    return c.allowed ? { geblokkeerd: false } : { geblokkeerd: true, tot: new Date(c.lockedUntil ?? Date.now()), door: 'ip' }
  }
}

/**
 * Legt een poging vast voor de IP- en gebruikersnaam-sleutel. Geeft het aantal mislukte
 * pogingen op de gebruikersnaam in de laatste 15 minuten terug (voor de pushmelding).
 */
export async function registreerPoging(p: {
  ip: string
  gebruikersnaam?: string
  gelukt: boolean
  soort?: 'crm' | 'klant'
}): Promise<number> {
  const geheugenSleutel = `${p.soort ?? 'crm'}:${p.ip}`
  if (p.gelukt) clearLoginAttempts(geheugenSleutel)
  else recordLoginFailure(geheugenSleutel)
  try {
    await ensureLoginTabellen()
    await sql`INSERT INTO login_pogingen (sleutel, gelukt) VALUES (${sleutelIp(p.ip, p.soort)}, ${p.gelukt})`
    if (!p.gebruikersnaam) return 0
    const sleutel = sleutelGebruiker(p.gebruikersnaam)
    await sql`INSERT INTO login_pogingen (sleutel, gelukt) VALUES (${sleutel}, ${p.gelukt})`
    if (p.gelukt) return 0
    const rows = await sql`
      SELECT COUNT(*)::int AS n FROM login_pogingen
      WHERE sleutel = ${sleutel} AND NOT gelukt AND tijdstip > NOW() - INTERVAL '15 minutes'
        AND tijdstip > COALESCE((SELECT MAX(tijdstip) FROM login_pogingen WHERE sleutel = ${sleutel} AND gelukt), 'epoch'::timestamptz)
    ` as any[]
    return rows[0]?.n ?? 0
  } catch (err) {
    console.error('[login] poging vastleggen mislukt', err)
    return 0
  }
}

/** Opruimen (dagelijkse cron): pogingen ouder dan 1 dag, loginlog ouder dan 1 jaar. */
export async function ruimLoginTabellenOp(): Promise<{ pogingen: number; log: number }> {
  await ensureLoginTabellen()
  const a = await sql`DELETE FROM login_pogingen WHERE tijdstip < NOW() - INTERVAL '1 day' RETURNING id` as any[]
  const b = await sql`DELETE FROM login_log WHERE tijdstip < NOW() - INTERVAL '365 days' RETURNING id` as any[]
  return { pogingen: a.length, log: b.length }
}

/* ── Loginlog ──────────────────────────────────────────────────────────── */

export type LogRegel = {
  gebruiker_id?: number | null
  gebruikersnaam: string
  ip: string
  user_agent: string
  apparaat_id: string | null
  gelukt: boolean
  reden: string
}

export async function schrijfLoginLog(r: LogRegel): Promise<void> {
  try {
    await ensureLoginTabellen()
    await sql`
      INSERT INTO login_log (gebruiker_id, gebruikersnaam, ip, user_agent, apparaat_id, gelukt, reden)
      VALUES (${r.gebruiker_id ?? null}, ${r.gebruikersnaam.slice(0, 100)}, ${r.ip.slice(0, 64)},
              ${r.user_agent.slice(0, 500)}, ${r.apparaat_id}, ${r.gelukt}, ${r.reden.slice(0, 60)})
    `
  } catch (err) {
    console.error('[login] loginlog schrijven mislukt', err)
  }
}

export async function laatsteLogins(aantal = 100): Promise<any[]> {
  await ensureLoginTabellen()
  return await sql`
    SELECT id, gebruiker_id, gebruikersnaam, ip, user_agent, apparaat_id, gelukt, reden, tijdstip
    FROM login_log ORDER BY tijdstip DESC LIMIT ${aantal}
  ` as any[]
}

/* ── Apparaat-id ───────────────────────────────────────────────────────── */

export function maakApparaatId(): string {
  return randomBytes(24).toString('base64url') // 32 tekens
}

export function geldigApparaatId(v: string | undefined | null): string | null {
  return v && /^[A-Za-z0-9_-]{32}$/.test(v) ? v : null
}

/* ── Browser/OS en locatie voor de melding ─────────────────────────────── */

export function beschrijfApparaat(ua: string): string {
  const browser =
    /Edg\//.test(ua) ? 'Edge'
    : /OPR\//.test(ua) ? 'Opera'
    : /SamsungBrowser\//.test(ua) ? 'Samsung Internet'
    : /Firefox\//.test(ua) ? 'Firefox'
    : /CriOS\/|Chrome\//.test(ua) ? 'Chrome'
    : /Safari\//.test(ua) ? 'Safari'
    : 'onbekende browser'
  const os =
    /iPhone/.test(ua) ? 'iPhone'
    : /iPad/.test(ua) ? 'iPad'
    : /Android/.test(ua) ? 'Android'
    : /Windows/.test(ua) ? 'Windows'
    : /Mac OS X|Macintosh/.test(ua) ? 'macOS'
    : /Linux/.test(ua) ? 'Linux'
    : 'onbekend systeem'
  return `${browser} op ${os}`
}

/** Ongeveer de locatie uit de Vercel-headers, anders het IP. */
export function beschrijfLocatie(h: Headers, ip: string): string {
  const dec = (v: string | null) => {
    if (!v) return ''
    try { return decodeURIComponent(v).slice(0, 60) } catch { return '' }
  }
  const stad = dec(h.get('x-vercel-ip-city'))
  const land = dec(h.get('x-vercel-ip-country'))
  const plek = [stad, land].filter(Boolean).join(', ')
  return plek || `IP ${ip}`
}

/** Is dit apparaat al bekend voor deze gebruiker (vóór het schrijven van de huidige logregel)? */
export async function isNieuwApparaat(gebruikerId: number | null, gebruikersnaam: string, apparaatId: string): Promise<boolean> {
  try {
    await ensureLoginTabellen()
    const rows = gebruikerId
      ? await sql`SELECT 1 FROM login_log WHERE gelukt AND apparaat_id = ${apparaatId} AND (gebruiker_id = ${gebruikerId} OR gebruikersnaam = ${gebruikersnaam}) LIMIT 1` as any[]
      : await sql`SELECT 1 FROM login_log WHERE gelukt AND apparaat_id = ${apparaatId} AND gebruikersnaam = ${gebruikersnaam} LIMIT 1` as any[]
    return rows.length === 0
  } catch {
    return false
  }
}
