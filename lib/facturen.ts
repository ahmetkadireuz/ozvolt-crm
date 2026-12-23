import { sql } from '@/lib/db'
import { berekenTotalen, isCorrectieRegel, termijnCorrectie } from '@/lib/utils'
import { leesInstelling, zetInstelling } from '@/lib/instellingen'

/* ============================================================
   Facturen: nummering, aanmaken vanuit offerte en 50/50-splitsing
   in een voorschotfactuur + eindfactuur.

   Nummering: F<jj><volgnummer>, bv. F26002 (minimaal 3 cijfers, na 999 gewoon F261000).
   Het volgnummer loopt per jaar door over de oude vorm OZV-F-<jaar>-<nr> heen.
   Oudere facturen (OZVT-xxxx, OZV-F-…) blijven ongewijzigd; alleen nooit
   verstuurde concepten worden eenmalig omgenummerd (zie migreerFactuurnummers).

   Een concept heeft GEEN nummer (NULL, in de UI "Concept"). Het nummer komt pas
   bij het definitief maken (versturen, statuswijziging, betaallink of "Definitief maken"; opslaan
   laat een concept concept), met de factuurdatum van vandaag, atomisch uit de
   reeks van het lopende jaar (vanaf 2027: F27001). Een weggegooid concept laat
   dus geen gat achter. Demo-/testklanten krijgen "TEST-<id>" en nooit een nummer
   uit de echte reeks. Een definitieve factuur wordt nooit verwijderd: crediteren
   (soort 'credit') of vervallen (status 'vervallen', met reden). Alles staat in factuur_log.
   ============================================================ */

type Regel = { omschrijving: string; beschrijving?: string; aantal: number; prijs: number; btw: number; correctie?: boolean }

let _ensured = false

export async function ensureFactuurKolommen(): Promise<void> {
  if (_ensured) return
  // Snelle check: kolommen al aanwezig? Eén query i.p.v. zes DDL-rondes na een koude start.
  try {
    const ok = await sql`
      SELECT COUNT(*)::int AS n FROM information_schema.columns
      WHERE table_name = 'facturen'
        AND column_name IN ('betaal_url', 'betaal_url_2', 'betaling_50_50', 'soort', 'gekoppelde_factuur_id', 'is_demo')
    `
    const demo = await sql`
      SELECT COUNT(*)::int AS n FROM information_schema.columns
      WHERE table_name IN ('klanten', 'offertes') AND column_name = 'is_demo'
    `
    if (ok[0]?.n === 6 && demo[0]?.n === 2) { await ensureNummeringKolommen(); _ensured = true; await migreerFactuurnummers(); return }
  } catch { /* val terug op de volledige migratie */ }
  await sql`ALTER TABLE facturen ADD COLUMN IF NOT EXISTS betaal_url TEXT`
  await sql`ALTER TABLE facturen ADD COLUMN IF NOT EXISTS betaal_url_2 TEXT`
  await sql`ALTER TABLE facturen ADD COLUMN IF NOT EXISTS betaling_50_50 BOOLEAN DEFAULT FALSE`
  // soort: 'normaal' | 'voorschot' | 'eind'; gekoppelde_factuur_id wijst naar de andere helft
  await sql`ALTER TABLE facturen ADD COLUMN IF NOT EXISTS soort VARCHAR(20) NOT NULL DEFAULT 'normaal'`
  await sql`ALTER TABLE facturen ADD COLUMN IF NOT EXISTS gekoppelde_factuur_id INTEGER`
  // Demo-gegevens (bv. de demo-klant voor de Rabobank-beoordeling): nooit versturen, niet naar
  // Moneybird, geen Tikkie en niet meetellen in dashboard/fiscaal. Zie lib/demo.ts.
  await sql`ALTER TABLE facturen ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE`
  await sql`ALTER TABLE klanten ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE`
  await sql`ALTER TABLE offertes ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE`
  await ensureNummeringKolommen()
  _ensured = true
  await migreerFactuurnummers()
}

let _nummeringOk = false

/**
 * Nummering pas bij definitief, vervallen, creditnota's, betaling naar Moneybird en het logboek.
 * Eén snelle check na een koude start; anders de (idempotente) DDL.
 */
async function ensureNummeringKolommen(): Promise<void> {
  if (_nummeringOk) return
  try {
    const r = await sql`
      SELECT
        (SELECT COUNT(*)::int FROM information_schema.columns WHERE table_name = 'facturen'
          AND column_name IN ('vervallen_reden', 'gecrediteerd_factuur_id', 'betaald_via', 'betaald_op',
                              'moneybird_betaling_op', 'moneybird_sync_fout', 'moneybird_sync_op', 'moneybird_sync_bezig')) AS kolommen,
        (SELECT is_nullable FROM information_schema.columns WHERE table_name = 'facturen' AND column_name = 'factuurnummer') AS nullable,
        to_regclass('factuur_log') IS NOT NULL AS log
    `
    if (r[0]?.kolommen === 8 && r[0]?.nullable === 'YES' && r[0]?.log) { await zorgVoorUniekeNummerIndex(); _nummeringOk = true; return }
  } catch { /* val terug op de volledige migratie */ }
  // Concept = geen nummer. De unieke index blijft; NULL mag meerdere keren voorkomen.
  await sql`ALTER TABLE facturen ALTER COLUMN factuurnummer DROP NOT NULL`
  await sql`ALTER TABLE facturen ADD COLUMN IF NOT EXISTS vervallen_reden TEXT`
  // Creditnota (soort 'credit'): wijst naar de gecrediteerde factuur
  await sql`ALTER TABLE facturen ADD COLUMN IF NOT EXISTS gecrediteerd_factuur_id INTEGER`
  // Hoe/wanneer betaald (tikkie | rabo | handmatig | moneybird | creditnota) en of de betaling in Moneybird staat
  await sql`ALTER TABLE facturen ADD COLUMN IF NOT EXISTS betaald_via VARCHAR(20)`
  await sql`ALTER TABLE facturen ADD COLUMN IF NOT EXISTS betaald_op TIMESTAMPTZ`
  await sql`ALTER TABLE facturen ADD COLUMN IF NOT EXISTS moneybird_betaling_op TIMESTAMPTZ`
  // Laatste sync-poging en -fout (nachtelijke retry + melding); _bezig voorkomt twee gelijktijdige syncs
  await sql`ALTER TABLE facturen ADD COLUMN IF NOT EXISTS moneybird_sync_fout TEXT`
  await sql`ALTER TABLE facturen ADD COLUMN IF NOT EXISTS moneybird_sync_op TIMESTAMPTZ`
  await sql`ALTER TABLE facturen ADD COLUMN IF NOT EXISTS moneybird_sync_bezig TIMESTAMPTZ`
  await sql`CREATE INDEX IF NOT EXISTS idx_facturen_gecrediteerd ON facturen(gecrediteerd_factuur_id) WHERE gecrediteerd_factuur_id IS NOT NULL`
  await sql`
    CREATE TABLE IF NOT EXISTS factuur_log (
      id         SERIAL PRIMARY KEY,
      factuur_id INTEGER NOT NULL,
      actie      VARCHAR(40) NOT NULL,
      oud        TEXT,
      nieuw      TEXT,
      reden      TEXT,
      tijdstip   TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
  // Geen foreign key: het logboek blijft ook na het verwijderen van een concept bestaan
  await sql`CREATE INDEX IF NOT EXISTS idx_factuur_log_factuur ON factuur_log(factuur_id)`
  await zorgVoorUniekeNummerIndex()
  _nummeringOk = true
}

/**
 * Uniek factuurnummer (wettelijk verplicht); de retry op 23505 in kenFactuurnummerToe werkt alleen
 * hiermee. Bestaat er al een unieke index op facturen(factuurnummer), dan niets. Anders alleen
 * aanmaken als er geen dubbele nummers zijn; zijn die er wel, dan loggen en overslaan (nooit een
 * bestaand nummer aanpassen). NULL (concept) mag meerdere keren voorkomen.
 */
export async function zorgVoorUniekeNummerIndex(): Promise<'bestaat' | 'aangemaakt' | 'dubbel' | 'fout'> {
  try {
    const idx = await sql`
      SELECT 1 FROM pg_index i
      JOIN pg_class t ON t.oid = i.indrelid
      JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = i.indkey[0]
      WHERE t.relname = 'facturen' AND i.indisunique AND i.indnatts = 1 AND a.attname = 'factuurnummer'
      LIMIT 1
    `
    if (idx[0]) return 'bestaat'
    const dubbel = await sql`
      SELECT factuurnummer, COUNT(*)::int AS n FROM facturen
      WHERE factuurnummer IS NOT NULL GROUP BY factuurnummer HAVING COUNT(*) > 1 LIMIT 20
    `
    if (dubbel.length > 0) {
      console.error('[facturen] unieke index op factuurnummer NIET aangemaakt: dubbele nummers aanwezig',
        JSON.stringify(dubbel.map((d: any) => `${d.factuurnummer} (${d.n}x)`)))
      return 'dubbel'
    }
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS ux_facturen_factuurnummer ON facturen(factuurnummer)`
    return 'aangemaakt'
  } catch (err) {
    console.error('[facturen] unieke index op factuurnummer niet aangemaakt:', err)
    return 'fout'
  }
}

/** Logboek: aanmaken, nummer, status, verwijderen, crediteren, vervallen, Moneybird-sync. Faalt stil. */
export async function logFactuur(
  factuurId: number, actie: string,
  p: { oud?: string | null; nieuw?: string | null; reden?: string | null } = {},
): Promise<void> {
  try {
    await ensureFactuurKolommen()
    await sql`
      INSERT INTO factuur_log (factuur_id, actie, oud, nieuw, reden)
      VALUES (${factuurId}, ${actie}, ${p.oud ?? null}, ${p.nieuw ?? null}, ${p.reden ? String(p.reden).slice(0, 2000) : null})
    `
  } catch (err) {
    console.error('[factuur_log]', factuurId, actie, err)
  }
}

export type FactuurLogRegel = { id: number; actie: string; oud: string | null; nieuw: string | null; reden: string | null; tijdstip: string }

export async function factuurLogboek(factuurId: number, max = 30): Promise<FactuurLogRegel[]> {
  await ensureFactuurKolommen()
  return (await sql`
    SELECT id, actie, oud, nieuw, reden, tijdstip FROM factuur_log
    WHERE factuur_id = ${factuurId} ORDER BY tijdstip DESC, id DESC LIMIT ${max}
  `) as FactuurLogRegel[]
}

let _gemigreerd = false

/**
 * Eenmalig en idempotent: concepten die nooit de deur uit zijn gegaan (status concept, niet in
 * Moneybird, niet betaald, geen Tikkie) en nog OZV-F-<jaar>-<nr> heten, krijgen F<jj><nr>
 * met hetzelfde volgnummer (OZV-F-2026-0002 → F26002). Al het andere blijft zoals het is.
 */
async function migreerFactuurnummers(): Promise<void> {
  if (_gemigreerd) return
  try {
    const tikkie = await sql`
      SELECT COUNT(*)::int AS n FROM information_schema.columns
      WHERE table_name = 'facturen' AND column_name IN ('tikkie_token', 'tikkie_betaald_op')
    `
    const metTikkie = tikkie[0]?.n === 2
    const kandidaten = await sql`
      SELECT f.id, f.factuurnummer FROM facturen f
      WHERE f.factuurnummer ~ '^OZV-F-[0-9]{4}-[0-9]+$'
        AND f.status = 'concept' AND f.moneybird_id IS NULL
    `
    for (const k of kandidaten) {
      const [, jaar, nr] = String(k.factuurnummer).match(/^OZV-F-(\d{4})-(\d+)$/) ?? []
      if (!jaar) continue
      const nieuw = factuurnummerVoor(Number(jaar), Number(nr))
      // Geen Tikkie (referentie = factuurnummer) en niet betaald; nooit een bestaand nummer overschrijven
      if (metTikkie) {
        await sql`
          UPDATE facturen SET factuurnummer = ${nieuw}, bijgewerkt_op = NOW()
          WHERE id = ${k.id} AND factuurnummer = ${k.factuurnummer} AND status = 'concept'
            AND moneybird_id IS NULL AND tikkie_token IS NULL AND tikkie_betaald_op IS NULL
            AND NOT EXISTS (SELECT 1 FROM facturen x WHERE x.factuurnummer = ${nieuw})
        `
      } else {
        await sql`
          UPDATE facturen SET factuurnummer = ${nieuw}, bijgewerkt_op = NOW()
          WHERE id = ${k.id} AND factuurnummer = ${k.factuurnummer} AND status = 'concept'
            AND moneybird_id IS NULL
            AND NOT EXISTS (SELECT 1 FROM facturen x WHERE x.factuurnummer = ${nieuw})
        `
      }
    }
    _gemigreerd = true
  } catch (err) {
    console.error('[facturen] factuurnummers omzetten naar F<jj><nr> mislukt:', err)
  }
}

/** F + 2-cijferig jaar + volgnummer van minimaal 3 cijfers: F26002, F261000 */
export function factuurnummerVoor(jaar: number, volgnummer: number): string {
  return `F${String(jaar).slice(-2)}${String(volgnummer).padStart(3, '0')}`
}

/** Het jaar in Nederland (een server in UTC zit op 1 januari tussen 00:00 en 01:00 nog in het oude jaar). */
export function huidigJaarNL(nu = new Date()): number {
  return Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam', year: 'numeric' }).format(nu))
}

/** Label voor een factuur zonder nummer (concept) */
export function factuurLabel(f: { factuurnummer?: string | null } | null | undefined): string {
  return f?.factuurnummer || 'Concept'
}

export const isTestNummer = (nr: unknown) => typeof nr === 'string' && /^(TEST|DEMO)-/.test(nr)

/** Demo-/testklant: is_demo, of een klantnaam die met "TEST" begint. Zo'n factuur krijgt nooit een echt nummer. */
export function isTestFactuur(f: { is_demo?: boolean | null; factuurnummer?: string | null } | null | undefined, klant?: { naam?: string | null; is_demo?: boolean | null } | null): boolean {
  if (!f) return false
  if (f.is_demo || klant?.is_demo || isTestNummer(f.factuurnummer)) return true
  return /^TEST\b/i.test(String(klant?.naam ?? '').trim())
}

/** Definitief = heeft een nummer en is geen concept meer (verstuurd, te laat, betaald, vervallen of creditnota) */
export function isDefinitief(f: { factuurnummer?: string | null; status?: string | null } | null | undefined): boolean {
  return !!f?.factuurnummer && f?.status !== 'concept'
}

/**
 * Kent een conceptfactuur zonder nummer atomisch het volgende nummer toe (of TEST-<id> voor een testklant),
 * met de factuurdatum van vandaag (NL) in hetzelfde statement.
 * Eén UPDATE-statement met het volgnummer erin; bij een gelijktijdige botsing (unieke index
 * ux_facturen_factuurnummer, zie zorgVoorUniekeNummerIndex) opnieuw.
 * Idempotent: heeft de factuur al een nummer, dan blijft dat staan.
 */
export async function kenFactuurnummerToe(factuurId: number): Promise<string> {
  await ensureFactuurKolommen()
  const rows = await sql`
    SELECT f.id, f.factuurnummer, f.is_demo, k.naam AS klant_naam, k.is_demo AS klant_demo
    FROM facturen f LEFT JOIN klanten k ON k.id = f.klant_id WHERE f.id = ${factuurId}
  `
  const f = rows[0]
  if (!f) throw new Error('Factuur niet gevonden')
  if (f.factuurnummer) return f.factuurnummer

  if (isTestFactuur(f, { naam: f.klant_naam, is_demo: f.klant_demo })) {
    const nr = `TEST-${factuurId}`
    const r = await sql`
      UPDATE facturen SET factuurnummer = ${nr}, is_demo = TRUE,
        factuurdatum = CASE WHEN status = 'concept' THEN (NOW() AT TIME ZONE 'Europe/Amsterdam')::date ELSE factuurdatum END,
        bijgewerkt_op = NOW()
      WHERE id = ${factuurId} AND factuurnummer IS NULL RETURNING factuurnummer
    `
    const nummer = r[0]?.factuurnummer ?? (await sql`SELECT factuurnummer FROM facturen WHERE id = ${factuurId}`)[0]?.factuurnummer
    if (r[0]) await logFactuur(factuurId, 'nummer', { nieuw: nummer, reden: 'testklant: nummer buiten de reeks' })
    return nummer
  }

  const jaar = huidigJaarNL()
  const yy = String(jaar).slice(-2)
  const oud = `OZV-F-${jaar}-`
  const nieuw = `^F${yy}[0-9]{3,}$`
  for (let poging = 0; poging < 5; poging++) {
    try {
      // Doorlopend over beide vormen in hetzelfde jaar (OZV-F-2026-0002 en F26002 delen de reeks)
      const r = await sql`
        UPDATE facturen SET
          factuurnummer = ${'F' + yy} || LPAD((
            SELECT (COALESCE(MAX(nr), 0) + 1)::text FROM (
              SELECT CAST(split_part(factuurnummer, '-', 4) AS INTEGER) AS nr FROM facturen
              WHERE factuurnummer LIKE ${oud + '%'} AND split_part(factuurnummer, '-', 4) ~ '^[0-9]+$'
              UNION ALL
              SELECT CAST(substr(factuurnummer, 4) AS INTEGER) AS nr FROM facturen
              WHERE factuurnummer ~ ${nieuw}
            ) t
          ), 3, '0'),
          -- Keuze c: factuurdatum = de dag van definitief maken (NL), in hetzelfde statement als het nummer
          factuurdatum = CASE WHEN status = 'concept' THEN (NOW() AT TIME ZONE 'Europe/Amsterdam')::date ELSE factuurdatum END,
          bijgewerkt_op = NOW()
        WHERE id = ${factuurId} AND factuurnummer IS NULL
        RETURNING factuurnummer
      `
      if (r[0]) {
        await logFactuur(factuurId, 'nummer', { nieuw: r[0].factuurnummer })
        return r[0].factuurnummer
      }
      // Intussen door een gelijktijdige aanroep genummerd
      const nu = (await sql`SELECT factuurnummer FROM facturen WHERE id = ${factuurId}`)[0]
      if (nu?.factuurnummer) return nu.factuurnummer
      throw new Error('Factuur niet gevonden')
    } catch (err: any) {
      if (err?.code !== '23505' || poging === 4) throw err
    }
  }
  throw new Error('Kon geen uniek factuurnummer bepalen')
}

/** Alleen ter informatie (bv. "volgende nummer wordt …"); het echte nummer komt uit kenFactuurnummerToe. */
export async function volgendFactuurnummer(jaar = huidigJaarNL()): Promise<string> {
  // Doorlopend over beide vormen in hetzelfde jaar: OZV-F-2026-0002 en F26002 delen de reeks
  const oud = `OZV-F-${jaar}-`
  const nieuw = `^F${String(jaar).slice(-2)}[0-9]{3,}$`
  const rows = await sql`
    SELECT COALESCE(MAX(nr), 0) AS max_nr FROM (
      SELECT CAST(split_part(factuurnummer, '-', 4) AS INTEGER) AS nr FROM facturen
      WHERE factuurnummer LIKE ${oud + '%'} AND split_part(factuurnummer, '-', 4) ~ '^[0-9]+$'
      UNION ALL
      SELECT CAST(substr(factuurnummer, 4) AS INTEGER) AS nr FROM facturen
      WHERE factuurnummer ~ ${nieuw}
    ) t
  `
  return factuurnummerVoor(jaar, Number(rows[0]?.max_nr ?? 0) + 1)
}

export type NieuweFactuur = {
  klant_id: number
  klus_id: number | null
  offerte_id?: number | null
  betalingstermijn?: number
  regels: Regel[]
  btw_pct: number
  notities?: string | null
  soort?: 'normaal' | 'voorschot' | 'eind' | 'credit'
  gekoppelde_factuur_id?: number | null
  gecrediteerd_factuur_id?: number | null
}

/**
 * Maakt een concept-factuur ZONDER nummer (factuurnummer NULL). Het nummer komt pas bij het
 * definitief maken (kenFactuurnummerToe). is_demo gaat mee van de klant.
 */
export async function maakFactuur(f: NieuweFactuur): Promise<{ id: number; factuurnummer: string | null }> {
  await ensureFactuurKolommen()
  const termijn = f.betalingstermijn ?? (await leesBetaaltermijnen()).standaard
  const rows = await sql`
    INSERT INTO facturen (factuurnummer, klant_id, klus_id, offerte_id, status, factuurdatum, betalingstermijn,
                          regels, btw_pct, notities, soort, gekoppelde_factuur_id, gecrediteerd_factuur_id, is_demo)
    VALUES (NULL, ${f.klant_id}, ${f.klus_id}, ${f.offerte_id ?? null}, 'concept', (NOW() AT TIME ZONE 'Europe/Amsterdam')::date,
            ${termijn}, ${JSON.stringify(f.regels)}::jsonb, ${f.btw_pct}, ${f.notities ?? null},
            ${f.soort ?? 'normaal'}, ${f.gekoppelde_factuur_id ?? null}, ${f.gecrediteerd_factuur_id ?? null},
            COALESCE((SELECT is_demo FROM klanten WHERE id = ${f.klant_id}), FALSE))
    RETURNING id, factuurnummer
  `
  await logFactuur(rows[0].id, 'aanmaken', { nieuw: f.soort ?? 'normaal' })
  return { id: rows[0].id, factuurnummer: rows[0].factuurnummer ?? null }
}

const r2 = (n: number) => Math.round(n * 100) / 100
const subtotaal = (regels: Regel[]) => regels.reduce((s, r) => s + Number(r.aantal) * Number(r.prijs), 0)
/** Regels uit jsonb; vangt ook een (oud) als tekst opgeslagen lijst op */
const alsLijst = (raw: unknown): Regel[] => {
  if (Array.isArray(raw)) return raw
  if (typeof raw === 'string') { try { const p = JSON.parse(raw); if (Array.isArray(p)) return p } catch {} }
  return []
}

export function offerteNummer(nr: number | string) {
  return `OZVT-${String(nr).padStart(4, '0')}`
}

/**
 * Factuurgegevens uit een offerte: de regels (zonder interne velden), de offertekorting
 * (bedrag in €) als negatieve regel, en de klant. Offerte-notities zijn intern en gaan nooit mee.
 */
async function factuurUitOfferte(offerteId: number) {
  const rows = await sql`SELECT * FROM offertes WHERE id = ${offerteId}`
  const o = rows[0]
  if (!o) throw new Error('Offerte niet gevonden')
  // Project is leidend: de factuur komt in hetzelfde project en krijgt de klant van het project
  if (!o.klus_id) throw new Error('Koppel de offerte eerst aan een project')
  if (o.status === 'vervangen') throw new Error('Deze offerte is vervangen; maak de factuur vanuit de nieuwe versie')
  const klus = await sql`SELECT klant_id FROM klussen WHERE id = ${o.klus_id}`

  const btwPct = Number(o.btw_pct ?? 21)
  const regels: Regel[] = alsLijst(o.regels).map(r => ({
    omschrijving: r.omschrijving ?? '',
    ...(r.beschrijving ? { beschrijving: r.beschrijving } : {}),
    aantal: Number(r.aantal ?? 0),
    prijs: Number(r.prijs ?? 0),
    btw: r.btw !== undefined && r.btw !== null && (r.btw as unknown) !== '' ? Number(r.btw) : btwPct,
  }))
  if (regels.length === 0) throw new Error('Deze offerte heeft nog geen regels')
  const korting = Math.min(Number(o.korting_pct ?? 0), subtotaal(regels))
  if (korting > 0) {
    regels.push({ omschrijving: 'Korting', aantal: 1, prijs: -r2(korting), btw: btwPct })
  }

  return {
    // Getekende offerte: klant ligt vast op de offerte; anders de klant van het project
    klant_id: o.accepted_at ? o.klant_id : (klus[0]?.klant_id ?? o.klant_id),
    klus_id: o.klus_id as number,
    regels,
    btw_pct: btwPct,
    betaling_50_50: !!o.betaling_50_50,
  }
}

/**
 * Factuur op basis van een offerte; de offertekorting (bedrag in €) wordt een negatieve regel.
 * Staat de offerte op 50/50, dan wordt de factuur direct gesplitst in een voorschotfactuur
 * (het teruggegeven id) en een eindfactuur; die blijft concept tot "Eindfactuur versturen" (bij oplevering).
 */
export async function maakFactuurVanOfferte(offerteId: number, opts: { autoSplits?: boolean } = {}) {
  const f = await factuurUitOfferte(offerteId)
  const { betaling_50_50: _plan, ...basis } = f
  const factuur = await maakFactuur({
    ...basis,
    offerte_id: offerteId,
    notities: null, // offerte-notities zijn intern en horen niet op de factuur (pdf/Moneybird)
  })
  if (f.betaling_50_50 && opts.autoSplits !== false) await splitsInVoorschot(factuur.id)
  return factuur
}

/** Waarom een factuur niet (meer) uit een offerte gevuld mag worden, of null als het kan. */
export function vullenGeblokkeerd(f: any): string | null {
  if (f.moneybird_id) return 'deze factuur staat al in Moneybird'
  if (f.status === 'betaald' || f.tikkie_betaald_op) return 'deze factuur is al betaald'
  if (f.status !== 'concept') return 'deze factuur is al verstuurd'
  if (isGesplitst(f)) return 'deze factuur is gesplitst in voorschot en eind'
  return null
}

/** Vervangt de regels van een conceptfactuur door die van een offerte uit hetzelfde project. */
export async function vulFactuurUitOfferte(factuurId: number, offerteId: number) {
  await ensureFactuurKolommen()
  const rows = await sql`SELECT * FROM facturen WHERE id = ${factuurId}`
  const factuur = rows[0]
  if (!factuur) throw new Error('Factuur niet gevonden')
  const blokkade = vullenGeblokkeerd(factuur)
  if (blokkade) throw new Error(`Overnemen kan niet: ${blokkade}`)
  const o = await factuurUitOfferte(offerteId)
  if (factuur.klus_id !== o.klus_id) throw new Error('Deze offerte hoort bij een ander project')

  await sql`
    UPDATE facturen SET regels = ${JSON.stringify(o.regels)}::jsonb, btw_pct = ${o.btw_pct},
      klant_id = ${o.klant_id}, offerte_id = ${offerteId}, bijgewerkt_op = NOW()
    WHERE id = ${factuurId} AND status = 'concept' AND moneybird_id IS NULL
  `
}

export type ProjectOfferte = { id: number; offertenummer: number; status: string; geaccepteerd: boolean; inclBtw: number; betaling5050: boolean }

/** Offertes van een project waaruit gefactureerd kan worden (niet vervangen), nieuwste eerst. */
export async function offertesVoorFactuur(klusId: number): Promise<ProjectOfferte[]> {
  const rows = await sql`
    SELECT * FROM offertes
    WHERE klus_id = ${klusId} AND status <> 'vervangen'
    ORDER BY datum DESC, id DESC
  `
  return rows.filter((o: any) => alsLijst(o.regels).length > 0).map((o: any) => ({
    id: o.id,
    offertenummer: o.offertenummer,
    status: o.status,
    geaccepteerd: !!o.accepted_at || o.status === 'geaccepteerd',
    inclBtw: r2(berekenTotalen(alsLijst(o.regels), Number(o.korting_pct ?? 0), Number(o.btw_pct ?? 21)).inclBtw),
    betaling5050: !!o.betaling_50_50,
  }))
}

/** Standaardkeuze: de nieuwste geaccepteerde offerte, anders de nieuwste. */
export function standaardOfferte(offertes: ProjectOfferte[]): ProjectOfferte | null {
  return offertes.find(o => o.geaccepteerd) ?? offertes[0] ?? null
}

/** Voorschot- of eindfactuur: de regels liggen vast en horen bij de andere helft. */
export function isGesplitst(f: { soort?: string | null } | null | undefined): boolean {
  return f?.soort === 'voorschot' || f?.soort === 'eind'
}

const AFTREK_PREFIX = 'Af: voorschotfactuur'
const isAftrekRegel = (r: Regel) => Number(r.prijs) < 0 && String(r.omschrijving ?? '').startsWith(AFTREK_PREFIX)
// Een concept heeft nog geen nummer: dan staat er alleen "voorschotfactuur"/"de eindfactuur";
// zodra beide helften een nummer hebben vult vulSplitsingNummersIn de nummers in.
const aftrekRegel = (voorschotNummer: string | null, voorschot: number, btw: number): Regel =>
  ({ omschrijving: voorschotNummer ? `${AFTREK_PREFIX} ${voorschotNummer}` : AFTREK_PREFIX, aantal: 1, prijs: -voorschot, btw })

const restantTekst = (eindNummer: string | null) => eindNummer ? `Restant volgt op eindfactuur ${eindNummer}` : 'Restant volgt op de eindfactuur'
const isVoorschotRegel = (r: Regel) => String(r.omschrijving ?? '').startsWith('Voorschot 50%') && !isCorrectieRegel(r)

async function voorschotRegel(f: any, eindNummer: string | null, voorschot: number, btw: number): Promise<Regel> {
  let bron = 'de werkzaamheden'
  if (f.offerte_id) {
    const o = await sql`SELECT offertenummer FROM offertes WHERE id = ${f.offerte_id}`
    if (o[0]) bron = `offerte ${offerteNummer(o[0].offertenummer)}`
  }
  return { omschrijving: `Voorschot 50% op ${bron}`, beschrijving: restantTekst(eindNummer), aantal: 1, prijs: voorschot, btw }
}

/**
 * Vult de nummers van een splitsing in de regelteksten in ("Af: voorschotfactuur F27001" op de
 * eindfactuur, "Restant volgt op eindfactuur F27002" op het voorschot), zodra de andere helft een
 * nummer heeft. Alleen op een helft die nog concept is en niet in Moneybird staat: een definitieve
 * factuur heeft vaste regels. Bedragen veranderen nooit. Idempotent.
 */
export async function vulSplitsingNummersIn(factuurId: number): Promise<void> {
  const paar = await splitsPaar(factuurId)
  if (!paar) return
  const { voorschot, eind } = paar
  if (eind.factuurnummer && voorschot.status === 'concept' && !voorschot.moneybird_id) {
    const vRegels = alsLijst(voorschot.regels)
    const vNieuw = vRegels.map(r => isVoorschotRegel(r) ? { ...r, beschrijving: restantTekst(eind.factuurnummer) } : r)
    if (JSON.stringify(vNieuw) !== JSON.stringify(vRegels)) {
      await sql`UPDATE facturen SET regels = ${JSON.stringify(vNieuw)}::jsonb WHERE id = ${voorschot.id} AND moneybird_id IS NULL AND status = 'concept'`
    }
  }
  if (voorschot.factuurnummer && eind.status === 'concept' && !eind.moneybird_id) {
    const eRegels = alsLijst(eind.regels)
    const eNieuw = eRegels.map(r => isAftrekRegel(r) ? { ...r, omschrijving: `${AFTREK_PREFIX} ${voorschot.factuurnummer}` } : r)
    if (JSON.stringify(eNieuw) !== JSON.stringify(eRegels)) {
      await sql`UPDATE facturen SET regels = ${JSON.stringify(eNieuw)}::jsonb WHERE id = ${eind.id} AND moneybird_id IS NULL AND status = 'concept'`
    }
  }
}

/** De regels van de splitsing zelf, zonder een bewuste bedragcorrectie (meer-/minderwerk). */
const zonderCorrectie = (regels: Regel[]) => regels.filter(r => !isCorrectieRegel(r))
const correctieRegels = (regels: Regel[]) => regels.filter(isCorrectieRegel)
/** Correctieregel als gewone factuurregel (na het ongedaan maken van de splitsing). */
const alsGewoneRegel = ({ correctie: _c, ...r }: Regel): Regel => r

export type SplitsingWijziging = { id: number; nummer: string; soort: 'voorschot' | 'eind'; van: number; naar: number }

export type SplitsingControle = {
  /** true = voorschot en eindfactuur tellen niet (meer) op tot het volledige bedrag, of het voorschot is niet de helft terwijl dat nog te herstellen is */
  afwijkend: boolean
  voorschotNummer: string
  eindNummer: string
  /** Bedragen incl. btw */
  voorschotNu: number
  /** De helft van het volledige bedrag (50%) */
  voorschotHoort: number
  aftrekNu: number
  /** Wat het voorschot na herstel wordt: de helft, of de aftrek op een eindfactuur die vastligt */
  voorschotWordt: number
  /** Facturen waarvan het bedrag door herstel verandert (incl. btw) */
  wijzigingen: SplitsingWijziging[]
  /** Facturen die vastliggen (betaald of in Moneybird) en dus nooit gewijzigd worden */
  ongewijzigd: { nummer: string; reden: string }[]
  /** Waarom herstellen niet (meer) kan, of null */
  blokkade: string | null
  /**
   * Beide helften liggen vast, maar niet allebei betaald: herstellen = deze factuur crediteren en
   * een nieuwe factuur met het juiste bedrag maken (nooit overschrijven).
   */
  viaCreditnota: { id: number; nummer: string } | null
}

const isBetaald = (f: any) => f?.status === 'betaald' || !!f?.tikkie_betaald_op

/**
 * Een betaalde, definitieve (verstuurde) of in Moneybird staande factuur ligt vast: die wordt nooit
 * meer overschreven. Wijzigen kan dan alleen nog via een creditnota met een nieuwe factuur.
 */
const vastReden = (f: any): string | null =>
  isBetaald(f) ? 'is al betaald' : f?.moneybird_id ? 'staat al in Moneybird'
  : isDefinitief(f) ? 'is al verstuurd' : null

/**
 * Controleert een voorschot-/eindfactuurpaar en bepaalt wat herstel zou doen.
 * - Beide facturen vrij: voorschot = de helft van alle regels (de eindfactuur zonder aftrekregel)
 *   en de "Af: voorschotfactuur"-regel op de eindfactuur is datzelfde bedrag.
 * - Eén factuur ligt vast (betaald of in Moneybird): die blijft ongewijzigd en alleen de andere
 *   wordt hersteld, zó dat voorschot + eindfactuur weer samen het volledige bedrag zijn.
 * - Beide liggen vast: herstellen kan niet.
 * Een correctieregel van "Bedrag aanpassen (meer-/minderwerk)" is een bewuste afwijking en telt
 * in deze controle niet mee; herstel laat die regel ook staan.
 */
export function controleerSplitsing(voorschot: any, eind: any): SplitsingControle {
  const vVast = vastReden(voorschot)
  const eVast = vastReden(eind)
  // Beide vast, niet allebei betaald: de niet-betaalde helft (bij voorkeur de eindfactuur) wordt
  // gecrediteerd en opnieuw uitgegeven. Reken alsof alleen de andere helft vastligt.
  let viaCreditnota: { id: number; nummer: string } | null = null
  let vRek = vVast, eRek = eVast
  if (vVast && eVast && !(isBetaald(voorschot) && isBetaald(eind))) {
    if (!isBetaald(eind)) { eRek = null; viaCreditnota = { id: eind?.id, nummer: eind?.factuurnummer ?? '' } }
    else { vRek = null; viaCreditnota = { id: voorschot?.id, nummer: voorschot?.factuurnummer ?? '' } }
  }
  const c = berekenControle(voorschot, eind, vRek, eRek)
  return { ...c, viaCreditnota: c.blokkade ? null : viaCreditnota }
}

function berekenControle(voorschot: any, eind: any, voorschotVast: string | null, eindVast: string | null): Omit<SplitsingControle, 'viaCreditnota'> {
  const btw = Number(eind?.btw_pct ?? voorschot?.btw_pct ?? 21)
  const incl = (netto: number, pct = btw) => r2(netto * (1 + pct / 100))
  const eindRegels = zonderCorrectie(alsLijst(eind?.regels))
  const voorschotCorrectie = subtotaal(correctieRegels(alsLijst(voorschot?.regels)))
  const eindCorrectie = subtotaal(correctieRegels(alsLijst(eind?.regels)))
  const volledig = subtotaal(eindRegels.filter(r => !isAftrekRegel(r)))
  const aftrek = -subtotaal(eindRegels.filter(isAftrekRegel))
  const voorschotNu = subtotaal(zonderCorrectie(alsLijst(voorschot?.regels)))
  const hoort = r2(volledig / 2)
  const gelijk = (a: number, b: number) => Math.abs(a - b) < 0.005

  // Het voorschotbedrag (ex btw) waar het paar na herstel op uitkomt
  const doel = eindVast ? r2(aftrek) : voorschotVast ? r2(voorschotNu) : hoort
  const afwijkend = voorschotVast || eindVast
    ? !gelijk(voorschotNu, aftrek)
    : !gelijk(voorschotNu, hoort) || !gelijk(aftrek, hoort)

  const voorschotBtw = Number(voorschot?.btw_pct ?? btw)
  const wijzigingen: SplitsingWijziging[] = []
  if (!voorschotVast) {
    const van = incl(voorschotNu + voorschotCorrectie, voorschotBtw), naar = incl(doel + voorschotCorrectie)
    if (!gelijk(van, naar)) wijzigingen.push({ id: voorschot?.id, nummer: factuurLabel(voorschot), soort: 'voorschot', van, naar })
  }
  if (!eindVast) {
    const van = incl(volledig - aftrek + eindCorrectie), naar = incl(volledig - doel + eindCorrectie)
    if (!gelijk(van, naar)) wijzigingen.push({ id: eind?.id, nummer: factuurLabel(eind), soort: 'eind', van, naar })
  }
  const ongewijzigd = [
    ...(voorschotVast ? [{ nummer: factuurLabel(voorschot), reden: voorschotVast }] : []),
    ...(eindVast ? [{ nummer: factuurLabel(eind), reden: eindVast }] : []),
  ]

  const blokkade =
    voorschotVast && eindVast ? 'beide facturen zijn al betaald'
    : volledig <= 0 ? 'de eindfactuur heeft geen regels meer'
    : eindVast && doel <= 0 ? `eindfactuur ${factuurLabel(eind)} ${eindVast} en heeft geen voorschot als aftrekregel`
    : voorschotVast && doel > volledig + 0.005 ? `voorschotfactuur ${factuurLabel(voorschot)} ${voorschotVast} en is hoger dan het volledige bedrag`
    : null

  return {
    afwijkend,
    voorschotNummer: factuurLabel(voorschot),
    eindNummer: factuurLabel(eind),
    voorschotNu: incl(voorschotNu, voorschotBtw),
    voorschotHoort: incl(hoort),
    aftrekNu: incl(aftrek),
    voorschotWordt: incl(doel),
    wijzigingen: blokkade ? [] : wijzigingen,
    ongewijzigd,
    blokkade,
  }
}

/* ── Betalingstermijn ──────────────────────────────────────────────────────
   Twee instellingen (Instellingen → Boekhouding):
   - factuur_betalingstermijn  standaard 14 dagen (algemene voorwaarden): nieuwe facturen,
                               ook de voorschotfactuur van een 50/50-splitsing.
   - betaaltermijn_eindfactuur standaard 7 dagen: de eindfactuur bij een 50/50-betaalplan.
   Bestaande facturen houden hun eigen termijn. */

export const BETAALTERMIJN_SLEUTEL = 'factuur_betalingstermijn'
export const BETAALTERMIJN_EIND_SLEUTEL = 'betaaltermijn_eindfactuur'
export const STANDAARD_BETAALTERMIJN = 14
export const STANDAARD_BETAALTERMIJN_EIND = 7
export type Betaaltermijnen = { standaard: number; eind: number }

const termijnOk = (n: unknown) => {
  if (n === null || n === undefined || n === '') return null
  const v = Math.round(Number(n))
  return Number.isFinite(v) && v >= 1 && v <= 90 ? v : null
}

export async function leesBetaaltermijnen(): Promise<Betaaltermijnen> {
  try {
    const [std, eind] = await Promise.all([
      leesInstelling<unknown>(BETAALTERMIJN_SLEUTEL),
      leesInstelling<unknown>(BETAALTERMIJN_EIND_SLEUTEL),
    ])
    // Oudere vorm { standaard } wordt ook gelezen
    const stdWaarde = std && typeof std === 'object' ? (std as any).standaard : std
    return {
      standaard: termijnOk(stdWaarde) ?? STANDAARD_BETAALTERMIJN,
      eind: termijnOk(eind) ?? STANDAARD_BETAALTERMIJN_EIND,
    }
  } catch (err) {
    console.error('[facturen] betalingstermijn lezen mislukt, standaardwaarden', err)
    return { standaard: STANDAARD_BETAALTERMIJN, eind: STANDAARD_BETAALTERMIJN_EIND }
  }
}

export async function zetBetaaltermijnen(t: { standaard: unknown; eind: unknown }): Promise<Betaaltermijnen> {
  const standaard = termijnOk(t.standaard)
  if (!standaard) throw new Error('Kies een betalingstermijn tussen 1 en 90 dagen')
  const eind = termijnOk(t.eind)
  if (!eind) throw new Error('Kies voor de eindfactuur (50/50) een termijn tussen 1 en 90 dagen')
  await zetInstelling(BETAALTERMIJN_SLEUTEL, standaard)
  await zetInstelling(BETAALTERMIJN_EIND_SLEUTEL, eind)
  return { standaard, eind }
}

/**
 * 50/50 (keuze Ahmet): de eindfactuur gaat NIET meer automatisch mee als de voorschotfactuur de
 * deur uit gaat. Hij blijft een concept zonder nummer tot de oplevering ("Eindfactuur versturen",
 * zie verstuurEindfactuur in lib/factuur-definitief.ts). Hier worden alleen de nummers in de
 * aftrek-/voorschotregels bijgewerkt zodra een helft een nummer heeft.
 * factuurId mag de voorschot- of de eindfactuur zijn. Idempotent; faalt nooit naar buiten.
 */
export async function werkSplitsingNummersBij(factuurId: number): Promise<void> {
  await vulSplitsingNummersIn(factuurId).catch(err => console.error('[facturen] nummers in splitsing', err))
}

/** De eindfactuur (50/50) bij een voorschot- of eindfactuur, of null. */
export async function zoekEindfactuur(factuurId: number): Promise<any | null> {
  await ensureFactuurKolommen()
  const f = (await sql`SELECT id, soort, gekoppelde_factuur_id FROM facturen WHERE id = ${factuurId}`)[0]
  if (!f) return null
  const eindId = f.soort === 'eind' ? f.id : f.soort === 'voorschot' ? f.gekoppelde_factuur_id : null
  if (!eindId) return null
  return (await sql`SELECT * FROM facturen WHERE id = ${eindId} AND soort = 'eind'`)[0] ?? null
}

/** Waarom "Eindfactuur versturen" (nog) niet kan, of null als het kan. `voorschot` mag ontbreken. */
export function eindfactuurVersturenGeblokkeerd(eind: any, voorschot?: any | null): string | null {
  if (!eind || eind.soort !== 'eind') return 'dit is geen eindfactuur van een 50/50-betaalplan'
  if (eind.status !== 'concept') return 'de eindfactuur is al verstuurd'
  if (eind.moneybird_id) return 'de eindfactuur staat al in Moneybird'
  if (voorschot && voorschot.status === 'concept') return 'verstuur eerst de voorschotfactuur'
  if (voorschot && voorschot.status === 'vervallen') return 'de voorschotfactuur is vervallen'
  return null
}

async function splitsPaar(factuurId: number) {
  const rows = await sql`SELECT * FROM facturen WHERE id = ${factuurId}`
  const f = rows[0]
  if (!f) throw new Error('Factuur niet gevonden')
  if (!isGesplitst(f) || !f.gekoppelde_factuur_id) return null
  const andere = (await sql`SELECT * FROM facturen WHERE id = ${f.gekoppelde_factuur_id}`)[0]
  if (!andere) return null
  return f.soort === 'voorschot' ? { voorschot: f, eind: andere } : { voorschot: andere, eind: f }
}

/** Heeft deze factuur al een creditnota? */
async function heeftCreditnota(factuurId: number): Promise<boolean> {
  const r = await sql`SELECT 1 FROM facturen WHERE gecrediteerd_factuur_id = ${factuurId} AND soort = 'credit' LIMIT 1`
  return !!r[0]
}

/**
 * Controle voor het factuurscherm; null als de factuur niet gesplitst is, de andere helft ontbreekt,
 * of een van beide helften al gecrediteerd of vervallen is (dan is de splitsing afgesloten).
 */
export async function splitsingControle(factuurId: number): Promise<SplitsingControle | null> {
  await ensureFactuurKolommen()
  const paar = await splitsPaar(factuurId)
  if (!paar) return null
  if ([paar.voorschot, paar.eind].some(x => x.status === 'vervallen')) return null
  if (await heeftCreditnota(paar.voorschot.id) || await heeftCreditnota(paar.eind.id)) return null
  return controleerSplitsing(paar.voorschot, paar.eind)
}

/**
 * Herstelt een scheefgelopen splitsing in één stap.
 * - Beide facturen nog concept: zelfde resultaat als ongedaan maken en opnieuw splitsen
 *   (voorschot = 50% van alle regels, eindfactuur = alle regels minus dat voorschot).
 * - Eén factuur ligt vast (betaald, verstuurd of in Moneybird): die blijft zoals hij is; alleen de
 *   andere wordt hersteld, zodat voorschot + eindfactuur samen weer het volledige bedrag zijn.
 * - Beide liggen vast (maar niet allebei betaald): de niet-betaalde helft wordt gecrediteerd en er
 *   komt een nieuwe factuur met het juiste bedrag. Een definitieve factuur wordt nooit overschreven.
 * Geeft terug van welke facturen het bedrag veranderd is, en eventueel de nieuwe factuur.
 */
export async function herstelSplitsing(factuurId: number) {
  await ensureFactuurKolommen()
  const paar = await splitsPaar(factuurId)
  if (!paar) throw new Error('Deze factuur is niet gesplitst')
  const { voorschot, eind } = paar
  const c = controleerSplitsing(voorschot, eind)
  if (c.blokkade) throw new Error(`Herstellen kan niet: ${c.blokkade}`)

  const regels = zonderCorrectie(alsLijst(eind.regels)).filter(r => !isAftrekRegel(r))
  // Een bewuste bedragcorrectie (meer-/minderwerk) blijft op zijn eigen factuur staan
  const voorschotCorr = correctieRegels(alsLijst(voorschot.regels))
  const eindCorr = correctieRegels(alsLijst(eind.regels))
  const btw = Number(eind.btw_pct ?? 21)
  const credit = c.viaCreditnota
  const eindVast = !!vastReden(eind) && credit?.id !== eind.id
  const voorschotVast = !!vastReden(voorschot) && credit?.id !== voorschot.id
  // Zelfde doelbedrag als in controleerSplitsing: de helft, of wat op de vaste factuur staat
  const bedrag = eindVast ? r2(-subtotaal(alsLijst(eind.regels).filter(isAftrekRegel)))
    : voorschotVast ? r2(subtotaal(zonderCorrectie(alsLijst(voorschot.regels))))
    : r2(subtotaal(regels) / 2)
  const nieuwVoorschot = async () => [await voorschotRegel(voorschot, eind.factuurnummer, bedrag, btw), ...voorschotCorr]
  const nieuwEind = () => [...regels, aftrekRegel(voorschot.factuurnummer, bedrag, btw), ...eindCorr]

  // Definitieve helft: crediteren en opnieuw uitgeven (de oude houdt zijn nummer en blijft bestaan)
  if (credit) {
    const doel = credit.id === eind.id ? eind : voorschot
    const r = await vervangViaCreditnota(doel, credit.id === eind.id ? nieuwEind() : await nieuwVoorschot(),
      'splitsing herstellen')
    return {
      voorschotId: (credit.id === voorschot.id ? r.nieuwId : voorschot.id) as number,
      eindId: (credit.id === eind.id ? r.nieuwId : eind.id) as number,
      gewijzigd: c.wijzigingen,
      creditnota: r,
    }
  }

  // De voorwaarden staan ook in de WHERE: een factuur die intussen betaald/verstuurd is of naar Moneybird ging, blijft onaangeroerd
  const bijgewerkt = new Set<number>()
  if (!voorschotVast) {
    const r = await sql`
      UPDATE facturen SET
        regels = ${JSON.stringify(await nieuwVoorschot())}::jsonb,
        btw_pct = ${btw}, betaling_50_50 = FALSE, bijgewerkt_op = NOW()
      WHERE id = ${voorschot.id} AND moneybird_id IS NULL AND status = 'concept'
      RETURNING id
    `
    if (!r[0]) throw new Error('Herstellen kan niet: de voorschotfactuur is intussen verstuurd, betaald of naar Moneybird gestuurd. Herlaad de pagina.')
    bijgewerkt.add(voorschot.id)
  }
  if (!eindVast) {
    const r = await sql`
      UPDATE facturen SET
        regels = ${JSON.stringify(nieuwEind())}::jsonb,
        bijgewerkt_op = NOW()
      WHERE id = ${eind.id} AND moneybird_id IS NULL AND status = 'concept'
      RETURNING id
    `
    if (r[0]) bijgewerkt.add(eind.id)
  }
  await werkSplitsingNummersBij(voorschot.id)
  return {
    voorschotId: voorschot.id as number,
    eindId: eind.id as number,
    gewijzigd: c.wijzigingen.filter(w => bijgewerkt.has(w.id)),
    creditnota: null as null | { creditId: number; creditNummer: string; nieuwId: number },
  }
}

/** Waarom het bedrag van deze termijn niet (meer) aangepast kan worden, of null als het kan. */
export function bedragAanpassenGeblokkeerd(f: any): string | null {
  if (!isGesplitst(f)) return 'deze factuur is niet gesplitst'
  if (isBetaald(f)) return 'deze factuur is al betaald'
  if (f?.status === 'vervallen') return 'deze factuur is vervallen'
  return null
}

/** true = deze termijn is definitief: bedrag aanpassen gaat via een creditnota en een nieuwe factuur */
export function bedragAanpassenViaCreditnota(f: any): boolean {
  return !!(f?.moneybird_id || isDefinitief(f))
}

/**
 * Meer-/minderwerk nadat de splitsing al loopt: zet het bedrag van één voorschot- of eindfactuur op
 * een nieuw bedrag. De bestaande regels blijven staan; het verschil komt als één correctieregel
 * (vlag `correctie` in de regel-JSON) met de omschrijving voor de klant erbij.
 * Opnieuw aanpassen vervangt die regel; `bedrag: null` haalt hem weg.
 * - Concept: de factuur zelf wordt aangepast.
 * - Definitief (verstuurd of in Moneybird): de factuur wordt gecrediteerd en er komt een nieuwe
 *   factuur met het nieuwe bedrag. Nooit overschrijven.
 * De andere factuur van het paar wordt hier nooit gewijzigd (alleen de koppeling bij een vervanging).
 */
export async function pasTermijnBedragAan(
  factuurId: number,
  p: { bedrag: number; inclBtw: boolean; omschrijving: string } | null,
) {
  await ensureFactuurKolommen()
  const f = (await sql`SELECT * FROM facturen WHERE id = ${factuurId}`)[0]
  if (!f) throw new Error('Factuur niet gevonden')
  const blokkade = bedragAanpassenGeblokkeerd(f)
  if (blokkade) throw new Error(`Bedrag aanpassen kan niet: ${blokkade}`)
  if (await heeftCreditnota(factuurId)) throw new Error('Bedrag aanpassen kan niet: deze factuur is al gecrediteerd')

  const btw = Number(f.btw_pct ?? 21)
  const basis = zonderCorrectie(alsLijst(f.regels))
  const incl = (netto: number) => r2(netto * (1 + btw / 100))
  const van = incl(subtotaal(alsLijst(f.regels)))
  let regels = basis
  if (p) {
    const omschrijving = String(p.omschrijving ?? '').trim()
    if (!omschrijving) throw new Error('Vul een korte omschrijving voor de klant in')
    if (!Number.isFinite(p.bedrag) || p.bedrag <= 0) throw new Error('Het nieuwe bedrag moet hoger zijn dan € 0')
    const nieuw = termijnCorrectie(subtotaal(basis), btw, p.bedrag, p.inclBtw)
    if (nieuw.ex <= 0) throw new Error('Het nieuwe bedrag moet hoger zijn dan € 0')
    // Geen verschil met het oorspronkelijke bedrag: dan is er ook geen correctieregel nodig
    if (Math.abs(nieuw.correctie) >= 0.005) {
      regels = [...basis, { omschrijving: omschrijving.slice(0, 200), aantal: 1, prijs: nieuw.correctie, btw, correctie: true }]
    }
  }
  const naar = incl(subtotaal(regels))
  const gewijzigd = Math.abs(van - naar) >= 0.005

  if (bedragAanpassenViaCreditnota(f)) {
    if (!gewijzigd) return { id: factuurId, nummer: factuurLabel(f), van, naar, gewijzigd: false, creditnota: null }
    const r = await vervangViaCreditnota(f, regels, p ? `bedrag aanpassen: ${p.omschrijving}` : 'bedragcorrectie verwijderen')
    return { id: r.nieuwId, nummer: factuurLabel(f), van, naar, gewijzigd: true, creditnota: r }
  }

  // Concept: zelfde vangrails als bij herstel, ook in de WHERE
  const r = await sql`
    UPDATE facturen SET regels = ${JSON.stringify(regels)}::jsonb, bijgewerkt_op = NOW()
    WHERE id = ${factuurId} AND soort IN ('voorschot', 'eind') AND moneybird_id IS NULL AND status = 'concept'
    RETURNING id
  `
  if (!r[0]) throw new Error('Bedrag aanpassen kan niet: de factuur is intussen verstuurd, betaald of naar Moneybird gestuurd. Herlaad de pagina.')
  return { id: factuurId, nummer: factuurLabel(f), van, naar, gewijzigd, creditnota: null }
}

/**
 * Splitst een conceptfactuur (nog niet definitief, niet in Moneybird, niet betaald) in een
 * voorschotfactuur (50%, deze factuur) en een nieuwe eindfactuur (alle regels minus het voorschot;
 * betalingstermijn zie leesBetaaltermijnen). De eindfactuur blijft een concept zonder nummer tot
 * de oplevering ("Eindfactuur versturen", zie verstuurEindfactuur). Elke factuur gaat apart naar Moneybird.
 */
export async function splitsInVoorschot(factuurId: number) {
  await ensureFactuurKolommen()
  const rows = await sql`SELECT * FROM facturen WHERE id = ${factuurId}`
  const f = rows[0]
  if (!f) throw new Error('Factuur niet gevonden')
  if (f.soort === 'voorschot' || f.soort === 'eind') return { voorschotId: f.soort === 'voorschot' ? f.id : f.gekoppelde_factuur_id }
  if (f.soort === 'credit') throw new Error('Een creditnota kan niet gesplitst worden')
  if (f.moneybird_id) throw new Error('Splitsen kan niet meer: deze factuur staat al in Moneybird')
  if (isBetaald(f)) throw new Error('Splitsen kan niet meer: deze factuur is al betaald')
  if (isDefinitief(f)) throw new Error('Splitsen kan niet meer: deze factuur is al verstuurd. Crediteer hem en maak een nieuwe factuur.')

  const regels: Regel[] = alsLijst(f.regels)
  const netto = subtotaal(regels)
  if (netto <= 0) throw new Error('Vul eerst de factuurregels in')
  const voorschot = r2(netto / 2)
  const btw = Number(f.btw_pct ?? 21)
  const termijnen = await leesBetaaltermijnen()

  const eind = await maakFactuur({
    klant_id: f.klant_id,
    klus_id: f.klus_id,
    offerte_id: f.offerte_id,
    // Eindfactuur bij 50/50: eigen instelling (standaard 7 dagen); de voorschotfactuur houdt zijn termijn.
    // Bij "Eindfactuur versturen" wordt de termijn opnieuw op deze instelling gezet.
    betalingstermijn: termijnen.eind,
    regels: [...regels, aftrekRegel(f.factuurnummer ?? null, voorschot, btw)],
    btw_pct: btw,
    notities: f.notities,
    soort: 'eind',
    gekoppelde_factuur_id: f.id,
  })

  await sql`
    UPDATE facturen SET
      regels = ${JSON.stringify([await voorschotRegel(f, eind.factuurnummer, voorschot, btw)])}::jsonb,
      soort = 'voorschot',
      gekoppelde_factuur_id = ${eind.id},
      betaling_50_50 = FALSE,
      bijgewerkt_op = NOW()
    WHERE id = ${factuurId} AND status = 'concept' AND moneybird_id IS NULL
  `
  await logFactuur(factuurId, 'splitsen', { nieuw: `voorschot + eindfactuur #${eind.id}` })
  await werkSplitsingNummersBij(factuurId)
  return { voorschotId: factuurId, eindId: eind.id, eindNummer: eind.factuurnummer }
}

/** Draait een splitsing terug zolang beide facturen nog concept zijn (geen nummer, niet in Moneybird, niet betaald). */
export async function maakSplitsingOngedaan(factuurId: number) {
  await ensureFactuurKolommen()
  const rows = await sql`SELECT * FROM facturen WHERE id = ${factuurId}`
  const f = rows[0]
  if (!f || f.soort === 'normaal' || f.soort === 'credit') return
  const voorschotId = f.soort === 'voorschot' ? f.id : f.gekoppelde_factuur_id
  const eindId = f.soort === 'eind' ? f.id : f.gekoppelde_factuur_id

  const paar = await sql`SELECT * FROM facturen WHERE id IN (${voorschotId}, ${eindId})`
  if (paar.some((x: any) => x.moneybird_id || isBetaald(x))) {
    throw new Error('Terugdraaien kan niet meer: een van beide facturen staat al in Moneybird of is betaald')
  }
  if (paar.some((x: any) => isDefinitief(x))) {
    throw new Error('Terugdraaien kan niet meer: de facturen zijn al verstuurd. Crediteer ze en maak een nieuwe factuur.')
  }
  const eind = paar.find((x: any) => x.id === eindId)
  const voorschot = paar.find((x: any) => x.id === voorschotId)
  if (eind?.factuurnummer) throw new Error('Terugdraaien kan niet meer: de eindfactuur heeft al een nummer. Zet hem op vervallen.')
  // Bedragcorrecties (meer-/minderwerk) van beide facturen gaan als gewone regels mee: het totaal blijft gelijk
  const regels: Regel[] = [
    ...alsLijst(eind?.regels).filter(r => !isAftrekRegel(r)),
    ...correctieRegels(alsLijst(voorschot?.regels)),
  ].map(alsGewoneRegel)

  await sql`
    UPDATE facturen SET regels = ${JSON.stringify(regels)}::jsonb, soort = 'normaal',
      gekoppelde_factuur_id = NULL, bijgewerkt_op = NOW()
    WHERE id = ${voorschotId}
  `
  // De eindfactuur is een concept zonder nummer: weggooien laat geen gat in de reeks
  const weg = await sql`DELETE FROM facturen WHERE id = ${eindId} AND factuurnummer IS NULL AND status = 'concept' AND moneybird_id IS NULL RETURNING id`
  if (weg[0]) await logFactuur(eindId, 'verwijderen', { reden: 'splitsing teruggedraaid' })
  await logFactuur(voorschotId, 'splitsing_ongedaan')
}

/* ── Verwijderen, vervallen en crediteren ──────────────────────────────── */

export const VERWIJDEREN_GEWEIGERD = 'Verstuurde factuur kan niet verwijderd worden — crediteer hem of zet hem op vervallen'

/** Aantal Tikkie-/Rabo-betaalpogingen (tabel betaalpogingen bestaat mogelijk nog niet). */
export async function aantalBetaalpogingen(factuurId: number): Promise<number> {
  const r = await sql`
    SELECT CASE WHEN to_regclass('betaalpogingen') IS NULL THEN 0
      ELSE (SELECT COUNT(*)::int FROM betaalpogingen WHERE factuur_id = ${factuurId}) END AS n
  `.catch(() => [{ n: 0 }])
  return Number(r[0]?.n ?? 0)
}

/**
 * Alleen een concept zonder nummer, zonder Moneybird-koppeling, zonder betaallink en zonder Tikkie-
 * of Rabo-poging mag weg (zie verwijderenGeblokkeerd). Geeft null bij succes, anders de reden (HTTP 409).
 */
export async function verwijderConcept(factuurId: number): Promise<string | null> {
  await ensureFactuurKolommen()
  const f = (await sql`SELECT * FROM facturen WHERE id = ${factuurId}`)[0]
  if (!f) return null
  const blokkade = verwijderenGeblokkeerd(f, await aantalBetaalpogingen(factuurId))
  if (blokkade) return blokkade
  // De voorwaarden staan ook in de WHERE: intussen genummerd, verstuurd of naar Moneybird = blijft staan
  const r = await sql`
    DELETE FROM facturen
    WHERE id = ${factuurId} AND status = 'concept' AND factuurnummer IS NULL AND moneybird_id IS NULL
      AND soort IN ('normaal')
    RETURNING id
  `
  if (!r[0]) return VERWIJDEREN_GEWEIGERD
  await logFactuur(factuurId, 'verwijderen', { oud: 'concept' })
  return null
}

/** Waarom deze factuur niet op vervallen kan, of null als het kan. */
export function vervallenGeblokkeerd(f: any): string | null {
  if (!f) return 'factuur niet gevonden'
  if (f.status === 'vervallen') return 'deze factuur is al vervallen'
  if (f.soort === 'credit') return 'een creditnota kan niet vervallen'
  if (isBetaald(f)) return 'deze factuur is al betaald — crediteer hem'
  if (f.moneybird_id) return 'deze factuur staat al in Moneybird — crediteer hem'
  return null
}

/**
 * Zet een onbetaalde factuur die niet in Moneybird staat op 'vervallen' (verplichte reden).
 * Het nummer blijft bestaan; de factuur telt niet mee in de omzet en gaat nooit naar Moneybird.
 */
export async function zetOpVervallen(factuurId: number, reden: string) {
  await ensureFactuurKolommen()
  const tekst = String(reden ?? '').trim()
  if (tekst.length < 3) throw new Error('Vul een reden in waarom de factuur vervalt')
  const f = (await sql`SELECT * FROM facturen WHERE id = ${factuurId}`)[0]
  const blokkade = vervallenGeblokkeerd(f)
  if (blokkade) throw new Error(`Vervallen kan niet: ${blokkade}`)
  // Ook een concept met een (oud) nummer kan vervallen; een concept zonder nummer kan gewoon weg
  const r = await sql`
    UPDATE facturen SET status = 'vervallen', vervallen_reden = ${tekst.slice(0, 1000)}, bijgewerkt_op = NOW()
    WHERE id = ${factuurId} AND status NOT IN ('betaald', 'vervallen') AND moneybird_id IS NULL
    RETURNING id
  `
  if (!r[0]) throw new Error('Vervallen kan niet: de factuur is intussen betaald of naar Moneybird gestuurd. Herlaad de pagina.')
  await logFactuur(factuurId, 'vervallen', { oud: f.status, nieuw: 'vervallen', reden: tekst })
}

/** Waarom deze factuur niet gecrediteerd kan worden, of null als het kan. */
export function crediterenGeblokkeerd(f: any): string | null {
  if (!f) return 'factuur niet gevonden'
  if (f.soort === 'credit') return 'dit is zelf een creditnota'
  if (f.status === 'vervallen') return 'deze factuur is vervallen'
  if (!isDefinitief(f)) return 'een concept hoeft niet gecrediteerd te worden — pas hem aan of verwijder hem'
  return null
}

/**
 * Creditnota bij een definitieve factuur: nieuwe factuur (soort 'credit') met dezelfde regels
 * negatief, een nummer uit dezelfde reeks en gecrediteerd_factuur_id = het origineel.
 * Was het origineel nog niet betaald, dan verrekenen origineel en creditnota elkaar (beide 'betaald',
 * betaald_via 'creditnota'; in Moneybird worden ze tegen elkaar weggestreept). Was het al betaald, dan
 * staat de creditnota op 'terug_te_betalen' tot de terugbetaling met "Terugbetaald" is vastgelegd.
 * De Moneybird-sync gebeurt daarna in maakDefinitief / zorgVoorMoneybirdFactuur.
 */
export async function crediteerFactuur(factuurId: number, reden?: string | null): Promise<{ creditId: number; creditNummer: string; origineelBetaald: boolean }> {
  await ensureFactuurKolommen()
  const f = (await sql`SELECT * FROM facturen WHERE id = ${factuurId}`)[0]
  const blokkade = crediterenGeblokkeerd(f)
  if (blokkade) throw new Error(`Crediteren kan niet: ${blokkade}`)
  if (await heeftCreditnota(factuurId)) throw new Error('Crediteren kan niet: deze factuur is al gecrediteerd')

  const regels = alsLijst(f.regels).map(({ correctie: _c, ...r }) => ({ ...r, prijs: -Number(r.prijs) }))
  const credit = await maakFactuur({
    klant_id: f.klant_id,
    klus_id: f.klus_id,
    offerte_id: f.offerte_id,
    betalingstermijn: 0,
    regels,
    btw_pct: Number(f.btw_pct ?? 21),
    notities: `Creditnota bij factuur ${f.factuurnummer}${reden ? ` — ${String(reden).trim().slice(0, 500)}` : ''}`,
    soort: 'credit',
    gecrediteerd_factuur_id: f.id,
  })
  // Testfactuur: creditnota ook buiten de reeks
  if (f.is_demo) await sql`UPDATE facturen SET is_demo = TRUE WHERE id = ${credit.id}`
  const creditNummer = await kenFactuurnummerToe(credit.id)
  const origineelBetaald = isBetaald(f)
  if (origineelBetaald) {
    // De klant krijgt geld terug: open laten tot de terugbetaling is vastgelegd
    await sql`UPDATE facturen SET status = 'terug_te_betalen', bijgewerkt_op = NOW() WHERE id = ${credit.id}`
    await logFactuur(credit.id, 'status', { oud: 'concept', nieuw: 'terug_te_betalen', reden: `factuur ${f.factuurnummer} was al betaald` })
  } else {
    await sql`
      UPDATE facturen SET status = 'betaald', betaald_via = 'creditnota', betaald_op = NOW(), bijgewerkt_op = NOW()
      WHERE id = ${credit.id}
    `
  }
  if (!origineelBetaald) {
    await sql`
      UPDATE facturen SET status = 'betaald', betaald_via = 'creditnota', betaald_op = NOW(), bijgewerkt_op = NOW()
      WHERE id = ${f.id} AND status <> 'betaald'
    `
    await logFactuur(f.id, 'status', { oud: f.status, nieuw: 'betaald', reden: `verrekend met creditnota ${creditNummer}` })
  }
  await logFactuur(f.id, 'crediteren', { nieuw: creditNummer, reden: reden ?? null })
  await logFactuur(credit.id, 'crediteren', { oud: f.factuurnummer, nieuw: creditNummer, reden: reden ?? null })
  return { creditId: credit.id, creditNummer, origineelBetaald }
}

/**
 * 50/50 met een definitieve helft: die helft crediteren en een nieuwe factuur (zelfde soort, zelfde
 * paar) met de juiste regels maken. De andere helft wijst daarna naar de nieuwe factuur.
 * De nieuwe factuur blijft concept zolang de oude dat ook kon; is de oude definitief, dan krijgt de
 * nieuwe meteen een nummer (definitief maken + Moneybird gebeurt in de route via maakDefinitief).
 */
async function vervangViaCreditnota(oud: any, regels: Regel[], reden: string): Promise<{ creditId: number; creditNummer: string; nieuwId: number }> {
  if (isBetaald(oud)) throw new Error(`Kan niet: factuur ${factuurLabel(oud)} is al betaald`)
  const { creditId, creditNummer } = await crediteerFactuur(oud.id, reden)
  const nieuw = await maakFactuur({
    klant_id: oud.klant_id,
    klus_id: oud.klus_id,
    offerte_id: oud.offerte_id,
    betalingstermijn: Number(oud.betalingstermijn ?? 14),
    regels,
    btw_pct: Number(oud.btw_pct ?? 21),
    notities: oud.notities ?? null,
    soort: oud.soort,
    gekoppelde_factuur_id: oud.gekoppelde_factuur_id,
  })
  if (oud.gekoppelde_factuur_id) {
    await sql`UPDATE facturen SET gekoppelde_factuur_id = ${nieuw.id}, bijgewerkt_op = NOW() WHERE id = ${oud.gekoppelde_factuur_id}`
  }
  await logFactuur(nieuw.id, 'vervangt', { oud: oud.factuurnummer, reden: `${reden}; ${oud.factuurnummer} gecrediteerd met ${creditNummer}` })
  await logFactuur(oud.id, 'vervangen', { nieuw: `#${nieuw.id}`, reden })
  return { creditId, creditNummer, nieuwId: nieuw.id }
}

/* ── Verwijderen ──────────────────────────────────────────────────────────
   Een factuurnummer blijft altijd bestaan (doorlopende nummering is wettelijk verplicht en
   Moneybird/klant kennen het nummer). Verwijderen mag alleen bij een concept dat nooit verstuurd
   is: geen nummer, niet in Moneybird, niet betaald, geen betaallink of Tikkie-/Rabo-poging en geen
   helft van een 50/50-splitsing. Anders: crediteren of op vervallen zetten. */

const veld = (f: any, k: string) => (f && f[k] !== undefined && f[k] !== null && f[k] !== '' ? f[k] : null)

/** Jaar + volgnummer uit F26012 of OZV-F-2026-0012; null bij andere (oude) vormen zoals OZVT-1010. */
export function factuurnummerDelen(nummer: string | null | undefined): { jaar: number; nr: number } | null {
  const n = String(nummer ?? '')
  let m = n.match(/^F(\d{2})(\d{3,})$/)
  if (m) return { jaar: 2000 + Number(m[1]), nr: Number(m[2]) }
  m = n.match(/^OZV-F-(\d{4})-(\d+)$/)
  if (m) return { jaar: Number(m[1]), nr: Number(m[2]) }
  return null
}

/** Hoogste uitgegeven volgnummer per jaar, over beide nummervormen (zie volgendFactuurnummer). */
export async function hoogsteFactuurnummers(): Promise<Map<number, number>> {
  const rows = await sql`SELECT factuurnummer FROM facturen`
  const max = new Map<number, number>()
  for (const r of rows as any[]) {
    const d = factuurnummerDelen(r.factuurnummer)
    if (d && d.nr > (max.get(d.jaar) ?? 0)) max.set(d.jaar, d.nr)
  }
  return max
}

/**
 * Waarom deze factuur niet verwijderd mag worden, of null als het mag. De strengste combinatie van
 * fix B (laatste, nooit verstuurde concept) en de nummering pas bij definitief: een concept zonder
 * nummer laat nooit een gat in de reeks achter, dus alleen dat mag weg.
 * `f` is een facturen-rij (SELECT *); `betaalpogingen` uit aantalBetaalpogingen (0 als onbekend).
 */
export function verwijderenGeblokkeerd(f: any, betaalpogingen = 0): string | null {
  const nr = factuurLabel(f)
  const crediteren = 'Crediteer hem of zet hem op vervallen.'
  if (f.status === 'betaald' || veld(f, 'tikkie_betaald_op') || veld(f, 'betaald_gemeld_op')) return `Factuur ${nr} is betaald en kan niet verwijderd worden. ${crediteren}`
  if (veld(f, 'moneybird_id')) return `Factuur ${nr} staat al in Moneybird en kan niet verwijderd worden. ${crediteren}`
  if (f.soort === 'credit') return `Creditnota ${nr} kan niet verwijderd worden.`
  if (f.status !== 'concept') return VERWIJDEREN_GEWEIGERD
  if (veld(f, 'factuurnummer')) return `Factuur ${nr} heeft al een vast nummer en kan niet verwijderd worden. ${crediteren}`
  if (veld(f, 'tikkie_token') || veld(f, 'betaal_token') || betaalpogingen > 0) return `Voor deze factuur is al een betaallink gemaakt, dus de klant kan hem gezien hebben. ${crediteren}`
  if (f.soort === 'voorschot' || f.soort === 'eind') {
    return 'Deze factuur is de helft van een 50/50-splitsing. Draai eerst de splitsing terug (Meer opties → 50/50 betaalplan).'
  }
  return null
}
