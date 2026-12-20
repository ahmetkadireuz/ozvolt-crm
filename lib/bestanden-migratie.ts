import { del } from '@vercel/blob'
import { sql, sqlQuery } from '@/lib/db'
import {
  bestandUrl, controleerBlob, herkenType, priveOpslagActief, registreer, zorgVoorBestandenTabel,
  type Bestand, type BestandSoort,
} from '@/lib/bestanden'

/*
 * Migratie van bestaande openbare Blob-URL's naar privé-opslag (lib/bestanden.ts).
 * Draait alleen als Ahmet op de knop drukt (Instellingen → Bestanden), in kleine stappen.
 *
 * 1. kopieer:  zoekt in álle tekst/JSON-kolommen van de database naar *.blob.vercel-storage.com-URL's,
 *              kopieert elk bestand naar de nieuwe opslag, registreert het in `bestanden` (met oude_url)
 *              en vervangt de verwijzingen door /api/bestanden/<id>. Idempotent: een URL die al in
 *              `bestanden` staat wordt niet opnieuw gekopieerd, alleen nog vervangen.
 * 2. verwijder-oud: (aparte knop, met bevestiging) verwijdert de oude openbare blob, maar alleen als
 *              de nieuwe kopie bestaat met dezelfde grootte én de oude URL nergens meer in de database staat.
 */

const BLOB_URL_RE = /https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com\/[^\s"'<>\\)?#]+/gi
const LIKE = '%.public.blob.vercel-storage.com/%'

type Kolom = { tabel: string; kolom: string; type: string }

function q(id: string) {
  return '"' + id.replace(/"/g, '""') + '"'
}

function cast(type: string) {
  if (type === 'jsonb') return '::jsonb'
  if (type === 'json') return '::json'
  if (type === 'character varying') return '::varchar'
  return ''
}

/** Alle tekst/JSON-kolommen in het public-schema, behalve de eigen registratietabel */
async function alleKolommen(): Promise<Kolom[]> {
  const rows = await sql`
    SELECT c.table_name AS tabel, c.column_name AS kolom, c.data_type AS type
    FROM information_schema.columns c
    JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
    WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
      AND c.data_type IN ('text', 'character varying', 'json', 'jsonb')
      AND c.table_name <> 'bestanden'
  `
  return rows as Kolom[]
}

/** Kolommen waarin nog openbare Blob-URL's staan, met het aantal rijen */
async function kolommenMetBlobs(): Promise<(Kolom & { rijen: number })[]> {
  const kol = await alleKolommen()
  if (kol.length === 0) return []
  const delen = kol.map((k, i) =>
    `SELECT ${i} AS i, COUNT(*)::int AS n FROM ${q(k.tabel)} WHERE ${q(k.kolom)}::text LIKE $1`)
  const res = await sqlQuery(delen.join(' UNION ALL '), [LIKE])
  return res.filter(r => r.n > 0).map(r => ({ ...kol[r.i], rijen: r.n }))
}

type Vondst = { url: string; tabel: string; kolom: string; rij: Record<string, any> }

async function zoekVerwijzingen(kolommen: Kolom[]): Promise<Vondst[]> {
  const uit: Vondst[] = []
  for (const k of kolommen) {
    const rows = await sqlQuery(
      `SELECT to_jsonb(t) AS rij, t.${q(k.kolom)}::text AS v FROM ${q(k.tabel)} t WHERE t.${q(k.kolom)}::text LIKE $1`, [LIKE])
    for (const r of rows) {
      for (const url of Array.from(new Set<string>(String(r.v ?? '').match(BLOB_URL_RE) ?? []))) {
        uit.push({ url, tabel: k.tabel, kolom: k.kolom, rij: r.rij ?? {} })
      }
    }
  }
  return uit
}

function getal(v: unknown): number | null {
  const n = Number(v)
  return Number.isInteger(n) && n > 0 ? n : null
}

/** Soort en eigenaar afleiden uit de plek waar de URL staat */
function eigenaar(v: Vondst): { soort: BestandSoort; klant_id: number | null; klus_id: number | null; offerte_id: number | null } {
  const r = v.rij
  switch (v.tabel) {
    case 'offertes':
      return { soort: v.kolom === 'bijlagen' ? 'offertebijlage' : 'offertefoto', offerte_id: getal(r.id), klant_id: getal(r.klant_id), klus_id: getal(r.klus_id) }
    case 'project_dossier':
      return { soort: 'dossierfoto', klus_id: getal(r.klus_id), klant_id: null, offerte_id: null }
    case 'opleveringsrapporten':
      return { soort: 'opleverrapport', klus_id: getal(r.klus_id), klant_id: getal(r.klant_id), offerte_id: null }
    case 'groenverklaringen':
      return { soort: 'groenverklaring', klant_id: getal(r.klant_id), klus_id: null, offerte_id: null }
    case 'producten':
      return { soort: 'product', klant_id: null, klus_id: null, offerte_id: null }
    case 'crm_instellingen':
      return { soort: 'instelling', klant_id: null, klus_id: null, offerte_id: null }
    default:
      // Onbekende plek: alleen voor Ozvolt zichtbaar (geen klanttoegang)
      return { soort: 'overig', klant_id: null, klus_id: null, offerte_id: null }
  }
}

function naamUitUrl(url: string) {
  try {
    const n = decodeURIComponent(new URL(url).pathname.split('/').pop() ?? '')
    return n.replace(/^\d{10,}-/, '').replace(/-[A-Za-z0-9]{20,}(\.[a-z0-9]+)$/i, '$1').slice(0, 120) || null
  } catch { return null }
}

/** Vervangt een oude URL door de nieuwe verwijzing in alle kolommen waar hij voorkomt */
async function vervang(oud: string, nieuw: string, kolommen: Kolom[]) {
  let rijen = 0
  for (const k of kolommen) {
    const res = await sqlQuery(
      `UPDATE ${q(k.tabel)} SET ${q(k.kolom)} = replace(${q(k.kolom)}::text, $1, $2)${cast(k.type)}
       WHERE strpos(${q(k.kolom)}::text, $1) > 0 RETURNING 1`, [oud, nieuw])
    rijen += res.length
  }
  return rijen
}

/** Komt deze tekst nog ergens in de database voor? */
async function nogInGebruik(tekst: string, kolommen: Kolom[]): Promise<boolean> {
  if (kolommen.length === 0) return false
  const delen = kolommen.map(k => `SELECT 1 FROM ${q(k.tabel)} WHERE strpos(${q(k.kolom)}::text, $1) > 0`)
  const res = await sqlQuery(`SELECT EXISTS (${delen.join(' UNION ALL ')}) AS j`, [tekst])
  return !!res[0]?.j
}

export type MigratieStatus = {
  verwijzingen: number          // aantal plekken (rij/kolom/URL) met een openbare Blob-URL
  unieke_urls: number           // aantal verschillende openbare URL's nog in de database
  kolommen: { tabel: string; kolom: string; rijen: number }[]
  geregistreerd: number         // bestanden in de nieuwe opslag
  gemigreerd: number            // waarvan overgezet vanaf een oude URL
  oud_te_verwijderen: number    // oude openbare blobs die nog bestaan
  oud_verwijderd: number
  prive_opslag: boolean
}

export async function migratieStatus(): Promise<MigratieStatus> {
  await zorgVoorBestandenTabel()
  const kol = await kolommenMetBlobs()
  const vondsten = await zoekVerwijzingen(kol)
  const tel = await sql`
    SELECT COUNT(*)::int AS totaal,
           COUNT(oude_url)::int AS gemigreerd,
           COUNT(*) FILTER (WHERE oude_url IS NOT NULL AND oude_verwijderd_op IS NULL)::int AS te_verwijderen,
           COUNT(oude_verwijderd_op)::int AS verwijderd
    FROM bestanden`
  return {
    verwijzingen: vondsten.length,
    unieke_urls: new Set(vondsten.map(v => v.url)).size,
    kolommen: kol.map(k => ({ tabel: k.tabel, kolom: k.kolom, rijen: k.rijen })),
    geregistreerd: tel[0].totaal,
    gemigreerd: tel[0].gemigreerd,
    oud_te_verwijderen: tel[0].te_verwijderen,
    oud_verwijderd: tel[0].verwijderd,
    prive_opslag: priveOpslagActief(),
  }
}

export type StapResultaat = {
  verwerkt: number
  gekopieerd: number
  hergebruikt: number
  verwijzingen_bijgewerkt: number
  mislukt: { url: string; reden: string }[]
  klaar: boolean
}

/** Eén stap kopiëren (max. `max` URL's). De knop roept dit herhaald aan tot klaar. */
export async function kopieerStap(max = 15, overslaan: string[] = []): Promise<StapResultaat> {
  await zorgVoorBestandenTabel()
  const kol = await kolommenMetBlobs()
  const vondsten = (await zoekVerwijzingen(kol)).filter(v => !overslaan.includes(v.url))
  // Per URL de eerste vondst als eigenaar (een URL kan op meerdere plekken staan, bv. bij een gekopieerde offerte)
  const perUrl = new Map<string, Vondst>()
  for (const v of vondsten) if (!perUrl.has(v.url)) perUrl.set(v.url, v)
  const urls = Array.from(perUrl.keys()).sort((a, b) => b.length - a.length).slice(0, max)

  const res: StapResultaat = { verwerkt: 0, gekopieerd: 0, hergebruikt: 0, verwijzingen_bijgewerkt: 0, mislukt: [], klaar: false }
  for (const url of urls) {
    res.verwerkt++
    try {
      const bestaand = await sql`SELECT * FROM bestanden WHERE oude_url = ${url}` as Bestand[]
      let b = bestaand[0]
      if (b) {
        res.hergebruikt++
      } else {
        const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(20000) })
        if (!r.ok) { res.mislukt.push({ url, reden: `Oud bestand niet op te halen (HTTP ${r.status})` }); continue }
        const buf = Buffer.from(await r.arrayBuffer())
        const e = eigenaar(perUrl.get(url)!)
        const n = await registreer(buf, herkenType(buf), { ...e, naam: naamUitUrl(url), oude_url: url })
        b = (await sql`SELECT * FROM bestanden WHERE id = ${n.id}`)[0] as Bestand
        res.gekopieerd++
      }
      // Pas verwijzingen bijwerken als de nieuwe kopie aantoonbaar goed staat
      if (!await controleerBlob(b)) { res.mislukt.push({ url, reden: 'Nieuwe kopie niet gevonden of grootte wijkt af' }); continue }
      res.verwijzingen_bijgewerkt += await vervang(url, bestandUrl(b.id), kol)
    } catch (err: any) {
      res.mislukt.push({ url, reden: err?.message ?? String(err) })
    }
  }
  res.klaar = perUrl.size - urls.length === 0 && res.mislukt.length === 0
  return res
}

export type VerwijderResultaat = { verwijderd: number; overgeslagen: { url: string; reden: string }[]; klaar: boolean }

/** Verwijdert oude openbare blobs (alleen na controle). Aparte knop met bevestiging. */
export async function verwijderOudeStap(max = 25): Promise<VerwijderResultaat> {
  await zorgVoorBestandenTabel()
  const kol = await alleKolommen()
  const rows = await sql`
    SELECT * FROM bestanden WHERE oude_url IS NOT NULL AND oude_verwijderd_op IS NULL
    ORDER BY aangemaakt_op LIMIT ${max + 1}` as Bestand[]
  const res: VerwijderResultaat = { verwijderd: 0, overgeslagen: [], klaar: rows.length <= max }
  for (const b of rows.slice(0, max)) {
    const oud = b.oude_url!
    if (await nogInGebruik(oud, kol)) { res.overgeslagen.push({ url: oud, reden: 'Oude URL staat nog in de database (eerst kopiëren)' }); continue }
    if (!await controleerBlob(b)) { res.overgeslagen.push({ url: oud, reden: 'Nieuwe kopie ontbreekt of wijkt af' }); continue }
    try {
      await del(oud)
      await sql`UPDATE bestanden SET oude_verwijderd_op = NOW() WHERE id = ${b.id}`
      res.verwijderd++
    } catch (err: any) {
      res.overgeslagen.push({ url: oud, reden: err?.message ?? String(err) })
    }
  }
  if (res.overgeslagen.length) res.klaar = false
  return res
}
