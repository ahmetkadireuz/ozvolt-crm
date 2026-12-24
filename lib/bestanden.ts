import crypto from 'crypto'
import { put, get, del, head, type PutCommandOptions } from '@vercel/blob'
import { sql } from '@/lib/db'
import { controleerUpload, herkenType, typeUitMime, MIME, type BestandType } from '@/lib/upload-controle'

/*
 * Geüploade bestanden (foto's, PDF's) — nooit meer via een openbare Blob-URL.
 *
 * - Elk bestand krijgt een rij in `bestanden` met een willekeurig id (128 bit).
 * - In de database en in de HTML staat alleen `/api/bestanden/<id>`; de echte Blob-URL
 *   blijft op de server.
 * - Opslag: een privé Blob-store als die is ingesteld (BLOB_PRIVE_STORE_ID of
 *   BLOB_PRIVE_READ_WRITE_TOKEN). Zonder privé-store gaat het bestand naar de bestaande
 *   store onder een onvoorspelbaar pad (256 bit) dat nergens naar buiten komt.
 * - Toegang regelt app/api/bestanden/[id]/route.ts (zie magBestandZien).
 */

export type BestandSoort =
  | 'dossierfoto'      // projectdossier: alleen Ozvolt, nooit de klant
  | 'opleverrapport'   // foto's in een opleverrapport: klant van het project
  | 'groenverklaring'  // klant
  | 'offertebijlage'   // klant van de offerte + publieke offertepagina
  | 'offertefoto'      // omslag/schouwfoto in een offerte: idem
  | 'product'          // productfoto's (komen op offertes)
  | 'instelling'       // bv. standaard omslagfoto offertepagina
  | 'overig'           // gemigreerd uit een onbekende plek: alleen Ozvolt

/** Soorten die een klant (eigen klantsessie) mag openen als het bestand bij hem hoort */
export const KLANT_SOORTEN: BestandSoort[] = ['opleverrapport', 'groenverklaring', 'offertebijlage', 'offertefoto']
/** Soorten zonder klant (algemene beelden op offertes): elke klant en elke offertepagina */
export const ALGEMENE_SOORTEN: BestandSoort[] = ['product', 'instelling']

export type Bestand = {
  id: string
  soort: BestandSoort
  klant_id: number | null
  klus_id: number | null
  offerte_id: number | null
  blob_pad: string
  opslag: 'prive' | 'openbaar'
  mime: string
  grootte: number
  naam: string | null
  oude_url: string | null
  aangemaakt_op: string
}

const ID_RE = /^[A-Za-z0-9_-]{22}$/
/** Verwijzing naar een bestand zoals die in de database/HTML staat (zonder handtekening) */
const PAD_RE = /\/api\/bestanden\/([A-Za-z0-9_-]{22})(?![A-Za-z0-9_?-])/g

export function bestandUrl(id: string) {
  return `/api/bestanden/${id}`
}

export function bestandIdUitUrl(url: unknown): string | null {
  if (typeof url !== 'string') return null
  const m = url.match(/^(?:https?:\/\/[^/]+)?\/api\/bestanden\/([A-Za-z0-9_-]{22})(?:\?.*)?$/)
  return m ? m[1] : null
}

export function isBestandUrl(url: unknown): boolean {
  return bestandIdUitUrl(url) !== null
}

// ── Tabel ────────────────────────────────────────────────────────────────

let _tabel = false
export async function zorgVoorBestandenTabel() {
  if (_tabel) return
  await sql`
    CREATE TABLE IF NOT EXISTS bestanden (
      id                 TEXT PRIMARY KEY,
      soort              TEXT NOT NULL,
      klant_id           INTEGER,
      klus_id            INTEGER,
      offerte_id         INTEGER,
      blob_pad           TEXT NOT NULL,
      opslag             TEXT NOT NULL DEFAULT 'prive',
      mime               TEXT NOT NULL,
      grootte            INTEGER NOT NULL DEFAULT 0,
      naam               TEXT,
      oude_url           TEXT UNIQUE,
      oude_verwijderd_op TIMESTAMPTZ,
      aangemaakt_op      TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
  await sql`CREATE INDEX IF NOT EXISTS idx_bestanden_klant ON bestanden(klant_id)`
  await sql`CREATE INDEX IF NOT EXISTS idx_bestanden_offerte ON bestanden(offerte_id)`
  _tabel = true
}

export async function haalBestand(id: string): Promise<Bestand | null> {
  if (!ID_RE.test(id)) return null
  await zorgVoorBestandenTabel()
  const rows = await sql`SELECT * FROM bestanden WHERE id = ${id}`
  return (rows[0] as Bestand) ?? null
}

// ── Opslag ───────────────────────────────────────────────────────────────

/** Privé-store ingesteld? Dan gaan nieuwe bestanden daarheen (access: 'private'). */
export function priveOpslagActief() {
  return !!(process.env.BLOB_PRIVE_STORE_ID || process.env.BLOB_PRIVE_READ_WRITE_TOKEN)
}

function priveStoreOpties(): { token?: string; storeId?: string } {
  if (process.env.BLOB_PRIVE_READ_WRITE_TOKEN) return { token: process.env.BLOB_PRIVE_READ_WRITE_TOKEN }
  return { storeId: process.env.BLOB_PRIVE_STORE_ID }
}

async function schrijfBlob(pad: string, data: Buffer, mime: string): Promise<'prive' | 'openbaar'> {
  const basis: Omit<PutCommandOptions, 'access'> = { contentType: mime, addRandomSuffix: false, cacheControlMaxAge: 60 }
  if (priveOpslagActief()) {
    await put(pad, data, { ...basis, access: 'private', ...priveStoreOpties() })
    return 'prive'
  }
  // Geen privé-store: bestaande store, onraadbaar pad; de URL verlaat de server nooit
  await put(pad, data, { ...basis, access: 'public' })
  return 'openbaar'
}

/** Leest de inhoud uit Blob. null als het bestand weg is. */
export async function leesBlob(b: Pick<Bestand, 'blob_pad' | 'opslag'>) {
  const r = b.opslag === 'prive'
    ? await get(b.blob_pad, { access: 'private', useCache: false, ...priveStoreOpties() })
    : await get(b.blob_pad, { access: 'public' })
  if (!r || r.statusCode !== 200) return null
  return r
}

/** Bestaat de blob en heeft hij de verwachte grootte? (controle bij migratie) */
export async function controleerBlob(b: Pick<Bestand, 'blob_pad' | 'opslag' | 'grootte'>): Promise<boolean> {
  try {
    const r = b.opslag === 'prive'
      ? await head(b.blob_pad, priveStoreOpties())
      : await head(b.blob_pad)
    return !!r && (!b.grootte || r.size === b.grootte)
  } catch {
    return false
  }
}

// ── Validatie ────────────────────────────────────────────────────────────

// Typeherkenning op inhoud (magic bytes) staat in lib/upload-controle.ts; hier opnieuw geëxporteerd
// zodat bestaande imports blijven werken.
export { herkenType, typeUitMime }
export type { BestandType }
export const FOTO_TYPES: BestandType[] = ['jpg', 'png', 'webp']
export const FOTO_TYPES_MET_HEIC: BestandType[] = ['jpg', 'png', 'webp', 'heic']
export const DOCUMENT_TYPES: BestandType[] = ['pdf', 'jpg', 'png', 'webp']

function nieuwId() {
  return crypto.randomBytes(16).toString('base64url') // 22 tekens, 128 bit
}

export type BewaarOpties = {
  soort: BestandSoort
  toegestaan: BestandType[]
  maxBytes: number
  klant_id?: number | null
  klus_id?: number | null
  offerte_id?: number | null
}

/**
 * Controleert en bewaart een upload. Geeft { id, url, ... } of { fout, status }.
 * De bestandsnaam wordt alleen (opgeschoond) bewaard als weergavenaam, nooit als pad.
 */
export async function bewaarBestand(file: File | null, o: BewaarOpties):
  Promise<{ id: string; url: string; naam: string | null; type: BestandType; mime: string; grootte: number } | { fout: string; status: number }> {
  const c = await controleerUpload(file, { toegestaan: o.toegestaan, maxBytes: o.maxBytes })
  if (!c.ok) return { fout: c.fout, status: c.status }
  const { buf, type } = c
  try {
    const r = await registreer(buf, type, { soort: o.soort, klant_id: o.klant_id, klus_id: o.klus_id, offerte_id: o.offerte_id, naam: c.naam })
    return { ...r, type }
  } catch (err: any) {
    console.error('[bestanden] opslaan mislukt:', err?.message ?? err)
    return { fout: 'Opslaan van het bestand is mislukt', status: 500 }
  }
}

/** Schrijft de inhoud weg en registreert het bestand (ook gebruikt door de migratie) */
export async function registreer(
  buf: Buffer,
  type: BestandType | null,
  m: { soort: BestandSoort; klant_id?: number | null; klus_id?: number | null; offerte_id?: number | null; naam?: string | null; oude_url?: string | null },
) {
  await zorgVoorBestandenTabel()
  const mime = type ? MIME[type] : 'application/octet-stream'
  const id = nieuwId()
  const pad = `b/${crypto.randomBytes(32).toString('hex')}${type ? '.' + type : ''}`
  const opslag = await schrijfBlob(pad, buf, mime)
  await sql`
    INSERT INTO bestanden (id, soort, klant_id, klus_id, offerte_id, blob_pad, opslag, mime, grootte, naam, oude_url)
    VALUES (${id}, ${m.soort}, ${m.klant_id ?? null}, ${m.klus_id ?? null}, ${m.offerte_id ?? null},
            ${pad}, ${opslag}, ${mime}, ${buf.length}, ${m.naam ?? null}, ${m.oude_url ?? null})
  `
  return { id, url: bestandUrl(id), naam: m.naam ?? null, mime, grootte: buf.length }
}

/** Verwijdert een bestand (blob + registratie). Fouten bij Blob worden gelogd, niet gegooid. */
export async function verwijderBestand(id: string) {
  const b = await haalBestand(id)
  if (!b) return
  try {
    await del(b.blob_pad, b.opslag === 'prive' ? priveStoreOpties() : undefined)
  } catch (err: any) {
    console.error('[bestanden] blob verwijderen mislukt:', err?.message ?? err)
  }
  await sql`DELETE FROM bestanden WHERE id = ${id}`
}

// ── Eigenaar & toegang ───────────────────────────────────────────────────

/** Bij welke klant hoort dit bestand? (via klus/offerte als er geen klant_id is vastgelegd) */
export async function klantVanBestand(b: Bestand): Promise<number | null> {
  if (b.offerte_id) {
    const r = await sql`SELECT klant_id FROM offertes WHERE id = ${b.offerte_id}`
    if (r[0]?.klant_id) return Number(r[0].klant_id)
  }
  if (b.klus_id) {
    const r = await sql`SELECT klant_id FROM klussen WHERE id = ${b.klus_id}`
    if (r[0]?.klant_id) return Number(r[0].klant_id)
  }
  return b.klant_id ?? null
}

/** Mag de klant met deze klantsessie dit bestand openen? Nooit dossierfoto's of 'overig'. */
export async function klantMagBestand(b: Bestand, klantId: number): Promise<boolean> {
  if (ALGEMENE_SOORTEN.includes(b.soort)) return true
  if (!KLANT_SOORTEN.includes(b.soort)) return false
  return (await klantVanBestand(b)) === klantId
}

// ── Ondertekende links ───────────────────────────────────────────────────

function linkSleutel(): Buffer {
  const s = process.env.SESSION_SECRET
  if (!s && process.env.NODE_ENV === 'production') throw new Error('SESSION_SECRET is niet ingesteld')
  return crypto.createHmac('sha256', s || 'dev-secret-change-in-production-min-32-chars!!').update('ozvolt-bestanden-link-v1').digest()
}

function handtekening(id: string, verloopt: number) {
  return crypto.createHmac('sha256', linkSleutel()).update(`${id}.${verloopt}`).digest('base64url')
}

export const LINK_GELDIG_SEC = 7 * 24 * 3600

/** Korte geldige link (standaard 7 dagen) voor de publieke offertepagina, mail of PDF */
export function getekendeLink(id: string, geldigSec = LINK_GELDIG_SEC, absoluut = false) {
  // Afronden op het uur: dezelfde pagina geeft binnen een uur dezelfde link (browsercache blijft bruikbaar)
  const verloopt = Math.ceil((Date.now() / 1000 + geldigSec) / 3600) * 3600
  const pad = `${bestandUrl(id)}?l=${verloopt}.${handtekening(id, verloopt)}`
  return absoluut ? (process.env.SITE_URL ?? 'https://portaal.ozvoltelektro.nl') + pad : pad
}

export function controleerLink(id: string, l: string | null): boolean {
  if (!l) return false
  const m = l.match(/^(\d{9,11})\.([A-Za-z0-9_-]{43})$/)
  if (!m) return false
  const verloopt = Number(m[1])
  if (verloopt * 1000 < Date.now()) return false
  const verwacht = Buffer.from(handtekening(id, verloopt))
  const gekregen = Buffer.from(m[2])
  return verwacht.length === gekregen.length && crypto.timingSafeEqual(verwacht, gekregen)
}

function vervangInData<T>(data: T, fn: (s: string) => string): T {
  const loop = (v: any): any => {
    if (typeof v === 'string') return v.includes('/api/bestanden/') ? fn(v) : v
    if (Array.isArray(v)) return v.map(loop)
    if (v && typeof v === 'object') {
      const proto = Object.getPrototypeOf(v)
      if (proto !== Object.prototype && proto !== null) return v // Date e.d. ongemoeid
      const uit: any = {}
      for (const [k, w] of Object.entries(v)) uit[k] = loop(w)
      return uit
    }
    return v
  }
  return loop(data)
}

/**
 * Vervangt in (geneste) data elke `/api/bestanden/<id>` door een ondertekende link — maar
 * alleen voor bestanden die bij deze klant horen (of algemene product-/instellingfoto's).
 * Voor de publieke offertepagina: de bezoeker heeft geen sessie, alleen het offertetoken.
 */
export async function tekenBestandUrlsVoorKlant<T>(data: T, klantId: number): Promise<T> {
  const ids = new Set<string>()
  vervangInData(data, s => { s.replace(PAD_RE, (heel, id) => { ids.add(id); return heel }); return s })
  if (ids.size === 0) return data
  await zorgVoorBestandenTabel()
  const rows = await sql`SELECT * FROM bestanden WHERE id = ANY(${Array.from(ids)})` as Bestand[]
  const toegestaan = new Set<string>()
  for (const b of rows) if (await klantMagBestand(b, klantId)) toegestaan.add(b.id)
  return vervangInData(data, s => s.replace(PAD_RE, (heel, id) => toegestaan.has(id) ? getekendeLink(id) : heel))
}
