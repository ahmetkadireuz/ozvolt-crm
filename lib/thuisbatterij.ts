/* ============================================================
   Thuisbatterij-offerte — gedeeld tussen server en client (geen database).
   De invoer staat per offerte in offertes.batterij (JSONB). Producten komen
   uit de productlijst; hier staan alleen de publieke velden (nooit inkoop,
   leverancier of interne notities).
   ============================================================ */

export type NoodstroomStand = 'inbegrepen' | 'optie' | 'niet'

/** vrijstaand: productrender met transparante achtergrond (eigen opmaak op de omslag). */
export type Foto = { url: string; alt: string; bijschrift?: string; vrijstaand?: boolean }

/** Foto-links: https, een eigen bestand onder /producten/ (meegeleverde productrenders)
    of een geüpload bestand (/api/bestanden/<id>, zie lib/bestanden.ts). */
export function fotoUrlGeldig(url: string): boolean {
  return /^https:\/\//i.test(url)
    || /^\/api\/bestanden\/[A-Za-z0-9_-]{22}$/.test(url)
    || /^\/producten\/[a-z0-9][a-z0-9._\/-]*$/i.test(url) && !url.includes('..')
}

/** Product zoals het op de offerte mag: geen prijzen, geen leverancier, geen notities. */
export type PubliekProduct = {
  id: number
  categorie: string
  merk: string
  model: string
  variant: string | null
  capaciteit_kwh: number | null
  garantie_jaren: number | null
  omvormer_geintegreerd: boolean | null
  specs: Record<string, string>
  foto_url: string | null
  foto_alt: string | null
  datasheet_bron: string | null
}

export type BatterijConfig = {
  omvormer_id: number | null
  module_id: number | null
  modules: number | null
  aanvraag: string
  aansluiting: string
  jaarverbruik_kwh: number | null
  zonnepanelen: number | null
  advies: string
  omslag_foto: Foto | null
  schouw_fotos: Foto[]
  rekenvoorbeeld: {
    aan: boolean
    /**
     * dynamisch: laden en leveren op prijsverschillen (dynamisch contract, twee blokken).
     * zon: eigen zonnestroom van overdag 's avonds zelf gebruiken (vast contract). Gebruikt
     * alleen blok 2: laad2 = vergoeding voor teruglevering, lever2 = uitgespaarde inkoopprijs,
     * kwh2 = kWh per dag; één cyclus per dag.
     */
    soort: RekenSoort
    laad1: number | null
    lever1: number | null
    laad2: number | null
    lever2: number | null
    cycli_per_dag: number | null
    dagen_per_jaar: number | null
    /** kWh per blok; leeg = bruikbare (of totale) capaciteit */
    kwh1: number | null
    kwh2: number | null
    opbrengst_jaar_hand: number | null
    terugverdien_hand: number | null
  }
  noodstroom: {
    stand: NoodstroomStand
    reserve_kwh: number | null
    vermogen_kw: number | null
    meerprijs_ex: number | null
  }
  btw: { aan: boolean; teruggaaf: number | null }
  /** Productgegevens op het moment van opslaan; na tekenen is dit leidend. */
  snapshot?: { omvormer: PubliekProduct | null; module: PubliekProduct | null }
  /** Alleen bij weergave gezet (niet opgeslagen): standaard omslagfoto uit de instellingen. */
  standaard_omslag?: Foto | null
}

/* ---------- Specificatievelden in de productlijst ---------- */

export type SpecVeld = {
  sleutel: string
  label: string
  eenheid?: string
  /** Voor welke categorieën het veld in het productformulier staat */
  voor: ('thuisbatterij' | 'omvormer' | 'laadpaal')[]
  hint?: string
}

export const SPEC_VELDEN: SpecVeld[] = [
  { sleutel: 'bruikbaar_kwh', label: 'Bruikbare capaciteit', eenheid: 'kWh', voor: ['thuisbatterij'] },
  { sleutel: 'celtype', label: 'Celtype', voor: ['thuisbatterij'], hint: 'bv. LFP (lithium-ijzerfosfaat)' },
  { sleutel: 'cycli', label: 'Laadcycli', voor: ['thuisbatterij'], hint: 'zoals in de datasheet' },
  { sleutel: 'ontlaaddiepte_pct', label: 'Ontlaaddiepte', eenheid: '%', voor: ['thuisbatterij'] },
  { sleutel: 'max_modules', label: 'Max. modules per systeem', voor: ['thuisbatterij'] },
  { sleutel: 'vermogen_kw', label: 'Nominaal vermogen', eenheid: 'kW', voor: ['omvormer'] },
  { sleutel: 'fasen', label: 'Aansluiting', voor: ['omvormer'], hint: 'bv. 3-fase' },
  { sleutel: 'max_pv_kwp', label: 'Max. zonnepanelen', eenheid: 'kWp', voor: ['omvormer'] },
  { sleutel: 'mppt', label: 'MPPT-ingangen', voor: ['omvormer'] },
  { sleutel: 'noodstroom_kw', label: 'Noodstroomvermogen', eenheid: 'kW', voor: ['omvormer'] },
  { sleutel: 'omschakeltijd', label: 'Omschakeltijd noodstroom', voor: ['omvormer'], hint: 'bv. < 10 ms' },
  { sleutel: 'rendement_pct', label: 'Max. rendement', eenheid: '%', voor: ['omvormer'] },
  { sleutel: 'gewicht_kg', label: 'Gewicht', eenheid: 'kg', voor: ['thuisbatterij', 'omvormer'] },
  { sleutel: 'afmetingen', label: 'Afmetingen (b × h × d)', eenheid: 'mm', voor: ['thuisbatterij', 'omvormer'] },
  { sleutel: 'ip_klasse', label: 'Beschermingsklasse', voor: ['thuisbatterij', 'omvormer'], hint: 'bv. IP65' },
  { sleutel: 'temperatuur', label: 'Werktemperatuur', voor: ['thuisbatterij', 'omvormer'], hint: 'bv. −10 tot 50 °C' },
  { sleutel: 'communicatie', label: 'Communicatie', voor: ['thuisbatterij', 'omvormer'], hint: 'bv. wifi, ethernet' },
  // Laadpalen (offertepagina: lib/laadpaal.ts en components/OfferteLaadpaal.tsx); garantie staat in garantie_jaren
  { sleutel: 'laad_kw', label: 'Max. laadvermogen', eenheid: 'kW', voor: ['laadpaal'], hint: 'bv. 22' },
  { sleutel: 'laad_fasen', label: 'Fasen', voor: ['laadpaal'], hint: 'bv. 1- of 3-fase, automatisch schakelen' },
  { sleutel: 'laad_aansluiting', label: 'Aansluiting', voor: ['laadpaal'], hint: 'bv. Type 2-contactdoos of vaste kabel' },
  { sleutel: 'mid_meter', label: 'MID-meter', voor: ['laadpaal'], hint: 'ja of nee' },
  { sleutel: 'rfid', label: 'RFID', voor: ['laadpaal'], hint: 'ja of nee' },
  { sleutel: 'connectiviteit', label: 'Connectiviteit', voor: ['laadpaal'], hint: 'bv. 4G, wifi, OCPP' },
  { sleutel: 'bescherming', label: 'Beschermingsgraad', voor: ['laadpaal'], hint: 'bv. IP54 / IK10' },
]

export const SPEC_SLEUTELS = SPEC_VELDEN.map(v => v.sleutel)

/** Specificaties uit invoer: alleen bekende sleutels, korte tekst, lege waarden weg. */
export function leesSpecs(v: unknown): Record<string, string> {
  let bron: any = v
  if (typeof v === 'string') { try { bron = JSON.parse(v) } catch { bron = {} } }
  const uit: Record<string, string> = {}
  if (!bron || typeof bron !== 'object') return uit
  for (const k of SPEC_SLEUTELS) {
    const s = typeof bron[k] === 'string' || typeof bron[k] === 'number' ? String(bron[k]).trim().slice(0, 120) : ''
    if (s) uit[k] = s
  }
  return uit
}

/* ---------- Getallen ---------- */

export function getal(v: unknown): number | null {
  if (v === null || v === undefined) return null
  const s = String(v).trim().replace(/\s/g, '')
  if (!s) return null
  // 1.234,5 → 1234.5 ; 9,3 → 9.3 ; 9.3 → 9.3
  const genormaliseerd = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s
  const n = Number(genormaliseerd)
  return Number.isFinite(n) ? n : null
}
const pos = (v: unknown, max = 1e7): number | null => {
  const n = getal(v)
  return n === null || n < 0 || n > max ? null : n
}
const tekst = (v: unknown, max = 2000) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const id = (v: unknown): number | null => {
  const n = getal(v)
  return n !== null && Number.isInteger(n) && n > 0 ? n : null
}
const rond = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d

function leesFoto(v: any): Foto | null {
  const url = tekst(v?.url, 1000)
  if (!fotoUrlGeldig(url)) return null
  return { url, alt: tekst(v?.alt, 200), ...(tekst(v?.bijschrift, 200) ? { bijschrift: tekst(v?.bijschrift, 200) } : {}) }
}

export function leesPubliekProduct(r: any): PubliekProduct | null {
  if (!r || typeof r !== 'object' || id(r.id) === null) return null
  const fotoUrl = tekst(r.foto_url, 1000)
  return {
    id: id(r.id)!,
    categorie: tekst(r.categorie, 40),
    merk: tekst(r.merk, 100),
    model: tekst(r.model, 150),
    variant: tekst(r.variant, 100) || null,
    capaciteit_kwh: pos(r.capaciteit_kwh),
    garantie_jaren: pos(r.garantie_jaren, 100),
    omvormer_geintegreerd: typeof r.omvormer_geintegreerd === 'boolean' ? r.omvormer_geintegreerd : null,
    specs: leesSpecs(r.specs),
    foto_url: fotoUrlGeldig(fotoUrl) ? fotoUrl : null,
    foto_alt: tekst(r.foto_alt, 200) || null,
    datasheet_bron: tekst(r.datasheet_bron, 200) || null,
  }
}

export type RekenSoort = 'dynamisch' | 'zon'

export const LEGE_BATTERIJ: BatterijConfig = {
  omvormer_id: null, module_id: null, modules: null,
  aanvraag: '', aansluiting: '', jaarverbruik_kwh: null, zonnepanelen: null, advies: '',
  omslag_foto: null, schouw_fotos: [],
  rekenvoorbeeld: {
    aan: false, soort: 'dynamisch', laad1: null, lever1: null, laad2: null, lever2: null,
    cycli_per_dag: null, dagen_per_jaar: null, kwh1: null, kwh2: null,
    opbrengst_jaar_hand: null, terugverdien_hand: null,
  },
  noodstroom: { stand: 'niet', reserve_kwh: null, vermogen_kw: null, meerprijs_ex: null },
  btw: { aan: false, teruggaaf: null },
}

/** Ruwe JSON (uit database of formulier) → nette config, of null als er niets is ingevuld. */
export function leesBatterij(v: unknown): BatterijConfig | null {
  let b: any = v
  if (typeof v === 'string') { try { b = JSON.parse(v) } catch { return null } }
  if (!b || typeof b !== 'object' || Array.isArray(b)) return null
  const rv = b.rekenvoorbeeld ?? {}
  const ns = b.noodstroom ?? {}
  const stand: NoodstroomStand = ns.stand === 'inbegrepen' || ns.stand === 'optie' ? ns.stand : 'niet'
  const cfg: BatterijConfig = {
    omvormer_id: id(b.omvormer_id),
    module_id: id(b.module_id),
    modules: (() => { const n = pos(b.modules, 50); return n !== null && n >= 1 ? Math.round(n) : null })(),
    aanvraag: tekst(b.aanvraag, 300),
    aansluiting: tekst(b.aansluiting, 60),
    jaarverbruik_kwh: pos(b.jaarverbruik_kwh, 1e6),
    zonnepanelen: (() => { const n = pos(b.zonnepanelen, 1000); return n === null ? null : Math.round(n) })(),
    advies: tekst(b.advies, 3000),
    omslag_foto: leesFoto(b.omslag_foto),
    schouw_fotos: (Array.isArray(b.schouw_fotos) ? b.schouw_fotos : []).map(leesFoto).filter(Boolean).slice(0, 4) as Foto[],
    rekenvoorbeeld: {
      aan: !!rv.aan,
      soort: rv.soort === 'zon' ? 'zon' : 'dynamisch',
      laad1: pos(rv.laad1, 10), lever1: pos(rv.lever1, 10),
      laad2: pos(rv.laad2, 10), lever2: pos(rv.lever2, 10),
      cycli_per_dag: pos(rv.cycli_per_dag, 10),
      dagen_per_jaar: pos(rv.dagen_per_jaar, 366),
      kwh1: pos(rv.kwh1, 1000),
      kwh2: pos(rv.kwh2, 1000),
      opbrengst_jaar_hand: pos(rv.opbrengst_jaar_hand),
      terugverdien_hand: pos(rv.terugverdien_hand, 100),
    },
    noodstroom: {
      stand,
      reserve_kwh: pos(ns.reserve_kwh, 1000),
      vermogen_kw: pos(ns.vermogen_kw, 1000),
      meerprijs_ex: pos(ns.meerprijs_ex),
    },
    btw: { aan: !!b.btw?.aan, teruggaaf: pos(b.btw?.teruggaaf) },
  }
  if (b.snapshot && typeof b.snapshot === 'object') {
    cfg.snapshot = { omvormer: leesPubliekProduct(b.snapshot.omvormer), module: leesPubliekProduct(b.snapshot.module) }
  }
  // Alleen door de server gezet (batterijVoorWeergave); vrijstaand = productrender
  const sf = leesFoto(b.standaard_omslag)
  if (sf) cfg.standaard_omslag = b.standaard_omslag?.vrijstaand === true ? { ...sf, vrijstaand: true } : sf
  return cfg
}

/** Er is een systeem gekozen: dan krijgt de offerte de volledige batterij-opbouw. */
export const batterijIngevuld = (c: BatterijConfig | null): c is BatterijConfig =>
  !!c && (c.module_id !== null || c.omvormer_id !== null)

/* ---------- Berekeningen ---------- */

export type Systeem = {
  omvormer: PubliekProduct | null
  module: PubliekProduct | null
  merk: string | null
  modules: number
  kwhPerModule: number | null
  totaalKwh: number | null
  bruikbaarKwh: number | null
  omvormerKw: number | null
  fasen: string | null
  gewichtKg: number | null
  noodstroomKw: number | null
  maxModules: number | null
}

const spec = (p: PubliekProduct | null, k: string) => (p ? getal(p.specs[k]) : null)

export function berekenSysteem(c: BatterijConfig): Systeem {
  const omvormer = c.snapshot?.omvormer ?? null
  const mod = c.snapshot?.module ?? null
  const modules = c.modules ?? (mod ? 1 : 0)
  const kwhPerModule = mod?.capaciteit_kwh ?? null
  const bruikbaarPer = spec(mod, 'bruikbaar_kwh')
  const gewModule = spec(mod, 'gewicht_kg')
  const gewOmv = spec(omvormer, 'gewicht_kg')
  const gewicht = gewModule !== null || gewOmv !== null ? (gewModule ?? 0) * modules + (gewOmv ?? 0) : null
  return {
    omvormer, module: mod,
    merk: mod?.merk || omvormer?.merk || null,
    modules,
    kwhPerModule,
    totaalKwh: kwhPerModule !== null && modules > 0 ? rond(kwhPerModule * modules) : null,
    bruikbaarKwh: bruikbaarPer !== null && modules > 0 ? rond(bruikbaarPer * modules) : null,
    omvormerKw: spec(omvormer, 'vermogen_kw'),
    fasen: omvormer?.specs.fasen || null,
    gewichtKg: gewicht !== null ? rond(gewicht, 1) : null,
    noodstroomKw: c.noodstroom.vermogen_kw ?? spec(omvormer, 'noodstroom_kw'),
    maxModules: spec(mod, 'max_modules'),
  }
}

export type Blok = { kwh: number; laad: number; lever: number; verschil: number; opbrengst: number }
export type Rekenvoorbeeld = {
  blokken: [Blok | null, Blok | null]
  cycliPerDag: number
  dagenPerJaar: number
  soort: RekenSoort
  perDag: number
  perJaarBerekend: number
  perJaar: number
  handmatig: boolean
}

/**
 * Indicatief rekenvoorbeeld. Per blok: kWh × (leverprijs − laadprijs). Eén blok is één keer
 * laden en leveren (een cyclus). Per dag: gemiddelde blokopbrengst × cycli per dag (leeg = het
 * aantal ingevulde blokken, dus de som). Per jaar: × dagen per jaar (leeg = 365).
 * Geeft null zonder capaciteit of zonder één compleet blok.
 */
export function berekenRekenvoorbeeld(c: BatterijConfig, s: Systeem): Rekenvoorbeeld | null {
  const rv = c.rekenvoorbeeld
  const standaardKwh = s.bruikbaarKwh ?? s.totaalKwh
  const blok = (kwhIn: number | null, laad: number | null, lever: number | null): Blok | null => {
    const kwh = kwhIn ?? standaardKwh
    if (!kwh || laad === null || lever === null) return null
    return { kwh, laad, lever, verschil: rond(lever - laad, 4), opbrengst: rond(kwh * (lever - laad)) }
  }
  const zon = rv.soort === 'zon'
  const blokken: [Blok | null, Blok | null] = zon
    ? [null, blok(rv.kwh2, rv.laad2, rv.lever2)]
    : [blok(rv.kwh1, rv.laad1, rv.lever1), blok(rv.kwh2, rv.laad2, rv.lever2)]
  const gevuld = blokken.filter(Boolean) as Blok[]
  if (gevuld.length === 0) return null
  const cycli = zon ? 1 : rv.cycli_per_dag ?? gevuld.length
  const dagen = rv.dagen_per_jaar ?? 365
  const gemiddeld = gevuld.reduce((t, b) => t + b.opbrengst, 0) / gevuld.length
  const perDag = rond(gemiddeld * cycli)
  const perJaarBerekend = Math.round(perDag * dagen)
  return {
    blokken, cycliPerDag: cycli, dagenPerJaar: dagen, perDag, soort: zon ? 'zon' : 'dynamisch',
    perJaarBerekend,
    perJaar: rv.opbrengst_jaar_hand ?? perJaarBerekend,
    handmatig: rv.opbrengst_jaar_hand !== null,
  }
}

/** Netto investering: incl. btw min de (indicatieve) btw-teruggaaf, als het btw-hoofdstuk aanstaat. */
export function nettoInvestering(c: BatterijConfig, inclBtw: number): number | null {
  if (!c.btw.aan || !c.btw.teruggaaf) return null
  return rond(Math.max(0, inclBtw - c.btw.teruggaaf))
}

/** Terugverdientijd in jaren (handmatig, of investering ÷ opbrengst per jaar). */
export function terugverdientijd(c: BatterijConfig, investering: number, rv: Rekenvoorbeeld | null): number | null {
  if (c.rekenvoorbeeld.terugverdien_hand !== null) return c.rekenvoorbeeld.terugverdien_hand
  if (!rv || rv.perJaar <= 0 || investering <= 0) return null
  return rond(investering / rv.perJaar, 1)
}

/* ---------- Opmaak ---------- */

export const fmtGetal = (n: number, d = 2) => n.toLocaleString('nl-NL', { maximumFractionDigits: d })
export const fmtKwh = (n: number) => `${fmtGetal(n, 2)} kWh`
export const fmtPrijsKwh = (n: number) => `€ ${n.toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 3 })}`
export const productNaam = (p: PubliekProduct | null) => (p ? [p.merk, p.model, p.variant].filter(Boolean).join(' ') : '')
