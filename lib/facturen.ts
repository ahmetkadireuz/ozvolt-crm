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
    if (ok[0]?.n === 6 && demo[0]?.n === 2) { _ensured = true; await migreerFactuurnummers(); return }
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
  // Uniek factuurnummer (wettelijk verplicht). Faalt stil als er al dubbele nummers bestaan.
  try {
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS ux_facturen_factuurnummer ON facturen(factuurnummer)`
  } catch (err) {
    console.error('[facturen] unieke index op factuurnummer niet aangemaakt (dubbele nummers aanwezig?):', err)
  }
  _ensured = true
  await migreerFactuurnummers()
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

export async function volgendFactuurnummer(jaar = new Date().getFullYear()): Promise<string> {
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
  soort?: 'normaal' | 'voorschot' | 'eind'
  gekoppelde_factuur_id?: number | null
}

/** Maakt een concept-factuur met het volgende nummer; probeert opnieuw bij een nummerbotsing. */
export async function maakFactuur(f: NieuweFactuur): Promise<{ id: number; factuurnummer: string }> {
  await ensureFactuurKolommen()
  const termijn = f.betalingstermijn ?? (await leesBetaaltermijnen()).standaard
  for (let poging = 0; poging < 3; poging++) {
    const nummer = await volgendFactuurnummer()
    try {
      const rows = await sql`
        INSERT INTO facturen (factuurnummer, klant_id, klus_id, offerte_id, status, factuurdatum, betalingstermijn,
                              regels, btw_pct, notities, soort, gekoppelde_factuur_id)
        VALUES (${nummer}, ${f.klant_id}, ${f.klus_id}, ${f.offerte_id ?? null}, 'concept', (NOW() AT TIME ZONE 'Europe/Amsterdam')::date,
                ${termijn}, ${JSON.stringify(f.regels)}::jsonb, ${f.btw_pct}, ${f.notities ?? null},
                ${f.soort ?? 'normaal'}, ${f.gekoppelde_factuur_id ?? null})
        RETURNING id, factuurnummer
      `
      return { id: rows[0].id, factuurnummer: rows[0].factuurnummer }
    } catch (err: any) {
      if (err?.code !== '23505' || poging === 2) throw err
    }
  }
  throw new Error('Kon geen uniek factuurnummer bepalen')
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
 * (het teruggegeven id) en een eindfactuur; die wordt zichtbaar zodra de voorschotfactuur verstuurd is.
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
const aftrekRegel = (voorschotNummer: string, voorschot: number, btw: number): Regel =>
  ({ omschrijving: `${AFTREK_PREFIX} ${voorschotNummer}`, aantal: 1, prijs: -voorschot, btw })

async function voorschotRegel(f: any, eindNummer: string, voorschot: number, btw: number): Promise<Regel> {
  let bron = 'de werkzaamheden'
  if (f.offerte_id) {
    const o = await sql`SELECT offertenummer FROM offertes WHERE id = ${f.offerte_id}`
    if (o[0]) bron = `offerte ${offerteNummer(o[0].offertenummer)}`
  }
  return { omschrijving: `Voorschot 50% op ${bron}`, beschrijving: `Restant volgt op eindfactuur ${eindNummer}`, aantal: 1, prijs: voorschot, btw }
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
}

/** Een betaalde factuur of een factuur in Moneybird ligt vast: die wordt nooit meer gewijzigd. */
const vastReden = (f: any): string | null =>
  f?.status === 'betaald' || f?.tikkie_betaald_op ? 'is al betaald' : f?.moneybird_id ? 'staat al in Moneybird' : null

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
  const voorschotVast = vastReden(voorschot)
  const eindVast = vastReden(eind)

  // Het voorschotbedrag (ex btw) waar het paar na herstel op uitkomt
  const doel = eindVast ? r2(aftrek) : voorschotVast ? r2(voorschotNu) : hoort
  const afwijkend = voorschotVast || eindVast
    ? !gelijk(voorschotNu, aftrek)
    : !gelijk(voorschotNu, hoort) || !gelijk(aftrek, hoort)

  const voorschotBtw = Number(voorschot?.btw_pct ?? btw)
  const wijzigingen: SplitsingWijziging[] = []
  if (!voorschotVast) {
    const van = incl(voorschotNu + voorschotCorrectie, voorschotBtw), naar = incl(doel + voorschotCorrectie)
    if (!gelijk(van, naar)) wijzigingen.push({ id: voorschot?.id, nummer: voorschot?.factuurnummer ?? '', soort: 'voorschot', van, naar })
  }
  if (!eindVast) {
    const van = incl(volledig - aftrek + eindCorrectie), naar = incl(volledig - doel + eindCorrectie)
    if (!gelijk(van, naar)) wijzigingen.push({ id: eind?.id, nummer: eind?.factuurnummer ?? '', soort: 'eind', van, naar })
  }
  const ongewijzigd = [
    ...(voorschotVast ? [{ nummer: voorschot?.factuurnummer ?? '', reden: voorschotVast }] : []),
    ...(eindVast ? [{ nummer: eind?.factuurnummer ?? '', reden: eindVast }] : []),
  ]

  const blokkade =
    voorschotVast && eindVast ? (
      [voorschot, eind].every(x => x?.status === 'betaald' || x?.tikkie_betaald_op) ? 'beide facturen zijn al betaald'
      : 'beide facturen zijn al betaald of staan in Moneybird')
    : volledig <= 0 ? 'de eindfactuur heeft geen regels meer'
    : eindVast && doel <= 0 ? `eindfactuur ${eind?.factuurnummer ?? ''} ${eindVast} en heeft geen voorschot als aftrekregel`
    : voorschotVast && doel > volledig + 0.005 ? `voorschotfactuur ${voorschot?.factuurnummer ?? ''} ${voorschotVast} en is hoger dan het volledige bedrag`
    : null

  return {
    afwijkend,
    voorschotNummer: voorschot?.factuurnummer ?? '',
    eindNummer: eind?.factuurnummer ?? '',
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
 * Bij 50/50 zijn beide termijnen tegelijk zichtbaar en te betalen: zodra de voorschotfactuur
 * de deur uit is (niet meer concept), gaat de eindfactuur mee naar 'verstuurd' met de datum van vandaag.
 * factuurId mag de voorschot- of de eindfactuur zijn. Idempotent.
 */
export async function zetEindfactuurMeeOpen(factuurId: number): Promise<void> {
  await sql`
    UPDATE facturen e SET status = 'verstuurd', factuurdatum = (NOW() AT TIME ZONE 'Europe/Amsterdam')::date, bijgewerkt_op = NOW()
    FROM facturen v
    WHERE v.soort = 'voorschot' AND e.soort = 'eind' AND v.gekoppelde_factuur_id = e.id
      AND (v.id = ${factuurId} OR e.id = ${factuurId})
      AND v.status <> 'concept' AND e.status = 'concept'
  `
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

/** Controle voor het factuurscherm; null als de factuur niet gesplitst is of de andere helft ontbreekt. */
export async function splitsingControle(factuurId: number): Promise<SplitsingControle | null> {
  const paar = await splitsPaar(factuurId)
  return paar ? controleerSplitsing(paar.voorschot, paar.eind) : null
}

/**
 * Herstelt een scheefgelopen splitsing in één stap; beide facturen houden hun nummer.
 * - Beide facturen vrij: zelfde resultaat als ongedaan maken en opnieuw splitsen
 *   (voorschot = 50% van alle regels, eindfactuur = alle regels minus dat voorschot).
 * - Eén factuur betaald of in Moneybird: die blijft zoals hij is; alleen de andere wordt
 *   hersteld, zodat voorschot + eindfactuur samen weer het volledige bedrag zijn.
 * Geeft terug van welke facturen het bedrag veranderd is (voor een nieuwe Tikkie).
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
  const eindVast = !!vastReden(eind)
  const voorschotVast = !!vastReden(voorschot)
  // Zelfde doelbedrag als in controleerSplitsing: de helft, of wat op de vaste factuur staat
  const bedrag = eindVast ? r2(-subtotaal(alsLijst(eind.regels).filter(isAftrekRegel)))
    : voorschotVast ? r2(subtotaal(zonderCorrectie(alsLijst(voorschot.regels))))
    : r2(subtotaal(regels) / 2)

  // De voorwaarden staan ook in de WHERE: een factuur die intussen betaald is of naar Moneybird ging, blijft onaangeroerd
  const bijgewerkt = new Set<number>()
  if (!voorschotVast) {
    const r = await sql`
      UPDATE facturen SET
        regels = ${JSON.stringify([await voorschotRegel(voorschot, eind.factuurnummer, bedrag, btw), ...voorschotCorr])}::jsonb,
        btw_pct = ${btw}, betaling_50_50 = FALSE, bijgewerkt_op = NOW()
      WHERE id = ${voorschot.id} AND moneybird_id IS NULL AND status <> 'betaald'
      RETURNING id
    `
    if (!r[0]) throw new Error('Herstellen kan niet: de voorschotfactuur is intussen betaald of naar Moneybird gestuurd. Herlaad de pagina.')
    bijgewerkt.add(voorschot.id)
  }
  if (!eindVast) {
    const r = await sql`
      UPDATE facturen SET
        regels = ${JSON.stringify([...regels, aftrekRegel(voorschot.factuurnummer, bedrag, btw), ...eindCorr])}::jsonb,
        bijgewerkt_op = NOW()
      WHERE id = ${eind.id} AND moneybird_id IS NULL AND status <> 'betaald'
      RETURNING id
    `
    if (r[0]) bijgewerkt.add(eind.id)
  }
  await zetEindfactuurMeeOpen(voorschot.id)
  return {
    voorschotId: voorschot.id as number,
    eindId: eind.id as number,
    gewijzigd: c.wijzigingen.filter(w => bijgewerkt.has(w.id)),
  }
}

/** Waarom het bedrag van deze termijn niet (meer) aangepast kan worden, of null als het kan. */
export function bedragAanpassenGeblokkeerd(f: any): string | null {
  if (!isGesplitst(f)) return 'deze factuur is niet gesplitst'
  const vast = vastReden(f)
  return vast ? `deze factuur ${vast}` : null
}

/**
 * Meer-/minderwerk nadat de splitsing al loopt: zet het bedrag van één nog open voorschot- of
 * eindfactuur op een nieuw bedrag. De bestaande regels blijven staan; het verschil komt als één
 * correctieregel (vlag `correctie` in de regel-JSON) met de omschrijving voor de klant erbij.
 * Opnieuw aanpassen vervangt die regel; `bedrag: null` haalt hem weg.
 * De andere factuur van het paar wordt hier nooit gelezen of gewijzigd.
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

  // Zelfde vangrails als bij herstel, ook in de WHERE: intussen betaald of naar Moneybird = niets wijzigen
  const r = await sql`
    UPDATE facturen SET regels = ${JSON.stringify(regels)}::jsonb, bijgewerkt_op = NOW()
    WHERE id = ${factuurId} AND soort IN ('voorschot', 'eind') AND moneybird_id IS NULL AND status <> 'betaald'
    RETURNING id
  `
  if (!r[0]) throw new Error('Bedrag aanpassen kan niet: de factuur is intussen betaald of naar Moneybird gestuurd. Herlaad de pagina.')
  const naar = incl(subtotaal(regels))
  return { id: factuurId, nummer: f.factuurnummer as string, van, naar, gewijzigd: Math.abs(van - naar) >= 0.005 }
}

/**
 * Splitst een factuur (nog niet in Moneybird, niet betaald) in een voorschotfactuur (50%, deze factuur)
 * en een nieuwe eindfactuur (alle regels minus het voorschot; betalingstermijn zie leesBetaaltermijnen).
 * Beide termijnen zijn tegelijk te betalen: de eindfactuur volgt de voorschotfactuur naar 'verstuurd'.
 * Elke factuur gaat apart naar Moneybird, dus de omzet telt precies één keer.
 */
export async function splitsInVoorschot(factuurId: number) {
  await ensureFactuurKolommen()
  const rows = await sql`SELECT * FROM facturen WHERE id = ${factuurId}`
  const f = rows[0]
  if (!f) throw new Error('Factuur niet gevonden')
  if (f.soort === 'voorschot' || f.soort === 'eind') return { voorschotId: f.soort === 'voorschot' ? f.id : f.gekoppelde_factuur_id }
  if (f.moneybird_id) throw new Error('Splitsen kan niet meer: deze factuur staat al in Moneybird')
  if (f.status === 'betaald' || f.tikkie_betaald_op) throw new Error('Splitsen kan niet meer: deze factuur is al betaald')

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
    // Eindfactuur bij 50/50: eigen instelling (standaard 7 dagen); de voorschotfactuur houdt zijn termijn
    betalingstermijn: termijnen.eind,
    regels: [...regels, aftrekRegel(f.factuurnummer, voorschot, btw)],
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
    WHERE id = ${factuurId}
  `
  // Was de factuur al verstuurd, dan is de eindfactuur meteen ook zichtbaar en te betalen
  await zetEindfactuurMeeOpen(factuurId)
  return { voorschotId: factuurId, eindId: eind.id, eindNummer: eind.factuurnummer }
}

/** Draait een splitsing terug zolang beide facturen niet in Moneybird staan en niet betaald zijn. */
export async function maakSplitsingOngedaan(factuurId: number) {
  await ensureFactuurKolommen()
  const rows = await sql`SELECT * FROM facturen WHERE id = ${factuurId}`
  const f = rows[0]
  if (!f || f.soort === 'normaal') return
  const voorschotId = f.soort === 'voorschot' ? f.id : f.gekoppelde_factuur_id
  const eindId = f.soort === 'eind' ? f.id : f.gekoppelde_factuur_id

  const paar = await sql`SELECT * FROM facturen WHERE id IN (${voorschotId}, ${eindId})`
  if (paar.some((x: any) => x.moneybird_id || x.status === 'betaald' || x.tikkie_betaald_op)) {
    throw new Error('Terugdraaien kan niet meer: een van beide facturen staat al in Moneybird of is betaald')
  }
  const eind = paar.find((x: any) => x.id === eindId)
  const voorschot = paar.find((x: any) => x.id === voorschotId)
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
  await sql`DELETE FROM facturen WHERE id = ${eindId}`
}

/* ── Verwijderen ──────────────────────────────────────────────────────────
   Een factuurnummer dat de deur uit is, blijft bestaan (doorlopende nummering is wettelijk
   verplicht en Moneybird/klant kennen het nummer). Verwijderen mag alleen bij een concept dat
   nooit verstuurd, niet in Moneybird en niet betaald is, én dat het laatst uitgegeven nummer
   van zijn jaar heeft (anders ontstaat er een gat in de reeks). Anders: crediteren in Moneybird. */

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
 * Waarom deze factuur niet verwijderd mag worden, of null als het mag.
 * `f` is een facturen-rij (SELECT *); `hoogste` uit hoogsteFactuurnummers().
 */
export function verwijderenGeblokkeerd(f: any, hoogste: Map<number, number>): string | null {
  const crediteren = 'Een factuur die de deur uit is, verwijder je niet: maak in Moneybird een creditfactuur.'
  if (f.status === 'betaald' || veld(f, 'tikkie_betaald_op') || veld(f, 'betaald_gemeld_op')) return `Factuur ${f.factuurnummer} is betaald. ${crediteren}`
  if (veld(f, 'moneybird_id')) return `Factuur ${f.factuurnummer} staat al in Moneybird. ${crediteren}`
  if (f.status !== 'concept') return `Factuur ${f.factuurnummer} is verstuurd (status ${f.status}). ${crediteren}`
  if (veld(f, 'tikkie_token') || veld(f, 'betaal_token')) return `Voor factuur ${f.factuurnummer} is al een betaallink gemaakt, dus de klant kan hem gezien hebben. ${crediteren}`
  if (veld(f, 'gekoppelde_factuur_id') && (f.soort === 'voorschot' || f.soort === 'eind')) {
    return `Factuur ${f.factuurnummer} is de helft van een 50/50-splitsing. Draai eerst de splitsing terug (Meer opties → 50/50 betaalplan).`
  }
  const d = factuurnummerDelen(f.factuurnummer)
  if (!d) return `Factuur ${f.factuurnummer} heeft een oud nummer en kan niet meer verwijderd worden.`
  if ((hoogste.get(d.jaar) ?? 0) !== d.nr) {
    return `Factuur ${f.factuurnummer} is niet het laatst uitgegeven factuurnummer; verwijderen geeft een gat in de nummering. Pas het concept aan en gebruik het alsnog (een concept telt nergens mee).`
  }
  return null
}
