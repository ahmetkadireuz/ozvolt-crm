/* ============================================================
   Offertepakketten — gedeeld tussen server en client (geen database).
   Een pakket zet in één keer regels, uitgangspunten, opties, werkafspraken
   en zo nodig het thuisbatterij-blok in een offerte. Een regel met een
   product neemt bij het invoegen de ACTUELE verkoopprijs en btw van dat
   product; een vrije regel heeft een eigen prijs in het pakket.
   Inkoop en marge zijn alleen voor de eigenaar en gaan nooit naar de klant.
   ============================================================ */

import type { RegelItem } from '@/lib/utils'
import { normaliseerUoItem, type UoItem } from '@/lib/uitgangspunten'

export type PakketBlok = 'laadpaal' | 'thuisbatterij'
export const PAKKET_BLOKKEN: { waarde: PakketBlok | ''; label: string }[] = [
  { waarde: '', label: 'Geen' },
  { waarde: 'laadpaal', label: 'Laadpaal' },
  { waarde: 'thuisbatterij', label: 'Thuisbatterij' },
]

export const PAKKET_CATEGORIEEN = [
  { waarde: 'laadpaal', label: 'Laadpaal' },
  { waarde: 'groepenkast', label: 'Groepenkast' },
  { waarde: 'thuisbatterij', label: 'Thuisbatterij' },
  { waarde: 'overig', label: 'Overig' },
] as const

export const PAKKET_EENHEDEN = [
  { waarde: 'st', label: 'st' },
  { waarde: 'm', label: 'm' },
  { waarde: 'groep', label: 'groep' },
] as const

/** Werkafspraak, zelfde vorm als offertes.wa_items (components/WerkafsprakenEditor). */
export type PakketWaItem = { omschrijving: string; door: 'ozvolt' | 'klant' | 'gezamenlijk'; toelichting: string }

/** Actuele productgegevens bij een pakketregel (inkoop alleen voor de eigenaar). */
export type PakketProduct = {
  id: number
  naam: string
  omschrijving: string | null
  categorie: string
  verkoopprijs_ex: number | null
  btw_pct: number
  actief: boolean
  inkoopprijs_ex?: number | null
}

export type PakketRegel = {
  product_id: number | null
  omschrijving: string
  beschrijving: string
  aantal: number
  /** Alleen gebruikt zonder product (vrije regel); null = nog invullen */
  prijs: number | null
  btw: number
  aantal_vragen: boolean
  eenheid: string | null
  /** Actueel product (alleen meegegeven door de server; niet opgeslagen) */
  product?: PakketProduct | null
}

export type Pakket = {
  id: number
  naam: string
  omschrijving: string
  categorie: string
  actief: boolean
  volgorde: number
  uo_items: UoItem[]
  wa_items: PakketWaItem[]
  blok: PakketBlok | null
  seed_sleutel: string | null
  regels: PakketRegel[]
  aangemaakt_op: string
  bijgewerkt_op: string
}

const getal = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}
const rond2 = (n: number) => Math.round(n * 100) / 100
const tekst = (v: unknown, max: number) => (typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, max)

export const productNaamKort = (p: { merk?: string | null; model?: string | null; variant?: string | null }) =>
  [p.merk, p.model, p.variant].filter(Boolean).join(' ')

/* ---------- Normaliseren (invoer van client of database) ---------- */

export function normaliseerWaItem(raw: any): PakketWaItem {
  const door = raw?.door === 'klant' || raw?.door === 'gezamenlijk' ? raw.door : 'ozvolt'
  return { omschrijving: tekst(raw?.omschrijving, 500), door, toelichting: tekst(raw?.toelichting, 5000) }
}

export function leesWaItems(raw: unknown): PakketWaItem[] {
  let arr: any[] = []
  if (Array.isArray(raw)) arr = raw
  else if (typeof raw === 'string') { try { const p = JSON.parse(raw); if (Array.isArray(p)) arr = p } catch {} }
  return arr.map(normaliseerWaItem).filter(i => i.omschrijving.trim() || i.toelichting.trim())
}

export function leesUoItemsPakket(raw: unknown): UoItem[] {
  let arr: any[] = []
  if (Array.isArray(raw)) arr = raw
  else if (typeof raw === 'string') { try { const p = JSON.parse(raw); if (Array.isArray(p)) arr = p } catch {} }
  return arr.map(normaliseerUoItem).filter(i => i.titel.trim() || i.tekst.trim() || i.meerprijs !== null)
}

export function normaliseerPakketRegel(raw: any): PakketRegel {
  const pid = getal(raw?.product_id)
  const aantal = getal(raw?.aantal)
  const btw = getal(raw?.btw)
  const eenheid = typeof raw?.eenheid === 'string' && raw.eenheid.trim() ? raw.eenheid.trim().slice(0, 20) : null
  return {
    product_id: pid !== null && Number.isInteger(pid) && pid > 0 ? pid : null,
    omschrijving: tekst(raw?.omschrijving, 500),
    beschrijving: tekst(raw?.beschrijving, 5000),
    aantal: aantal !== null && aantal >= 0 ? Math.min(aantal, 100000) : 1,
    prijs: pid ? null : (getal(raw?.prijs) === null ? null : rond2(getal(raw?.prijs)!)),
    btw: btw !== null && [0, 9, 21].includes(btw) ? btw : 21,
    aantal_vragen: raw?.aantal_vragen === true,
    eenheid,
  }
}

/* ---------- Prijzen en indicatie ---------- */

/** Verkoopprijs ex btw per stuk zoals die nu bij invoegen zou gelden (null = geen prijs). */
export function actuelePrijs(r: PakketRegel): number | null {
  if (r.product_id != null && r.product) return r.product.verkoopprijs_ex
  return r.prijs
}

export function actueleBtw(r: PakketRegel): number {
  if (r.product_id != null && r.product) return r.product.btw_pct ?? 21
  return r.btw
}

/** Wat er mis is met een pakketregel: inactief product, product weg, of geen prijs. */
export function regelProblemen(r: PakketRegel): string[] {
  const uit: string[] = []
  if (r.product_id != null && !r.product) uit.push('product bestaat niet meer')
  else if (r.product && !r.product.actief) uit.push('product is inactief')
  if (!(Number(actuelePrijs(r)) > 0)) uit.push('geen prijs')
  return uit
}

export type PakketIndicatie = {
  verkoop: number
  /** Inkoop van de productregels met bekende inkoop (alleen eigenaar) */
  inkoop: number
  /** Marge over de regels waarvan inkoop bekend is (verkoop daarvan − inkoop) */
  marge: number | null
  margePct: number | null
  zonderPrijs: number
  inactief: number
  /** Regels met product waarvan de inkoop niet bekend is */
  zonderInkoop: number
}

/** Totaal-indicatie met actuele prijzen; `aantallen` per regelindex overschrijft het standaardaantal. */
export function pakketIndicatie(regels: PakketRegel[], aantallen?: Record<number, number>): PakketIndicatie {
  let verkoop = 0, inkoop = 0, verkoopMetInkoop = 0, zonderPrijs = 0, inactief = 0, zonderInkoop = 0
  regels.forEach((r, i) => {
    const aantal = aantallen?.[i] ?? Number(r.aantal)
    const prijs = actuelePrijs(r)
    if (!(Number(prijs) > 0)) zonderPrijs++
    if (r.product_id != null && (!r.product || !r.product.actief)) inactief++
    verkoop += aantal * Number(prijs ?? 0)
    const ink = r.product ? getal(r.product.inkoopprijs_ex) : null
    if (ink !== null) { inkoop += aantal * ink; verkoopMetInkoop += aantal * Number(prijs ?? 0) }
    else if (r.product_id != null) zonderInkoop++
  })
  const heeftInkoop = regels.some(r => r.product && getal(r.product.inkoopprijs_ex) !== null)
  const marge = heeftInkoop ? rond2(verkoopMetInkoop - inkoop) : null
  return {
    verkoop: rond2(verkoop), inkoop: rond2(inkoop), marge,
    margePct: marge !== null && verkoopMetInkoop > 0 ? Math.round((marge / verkoopMetInkoop) * 1000) / 10 : null,
    zonderPrijs, inactief, zonderInkoop,
  }
}

/** Marge % van één regel (alleen als inkoop en prijs bekend zijn). */
export function regelMargePct(r: PakketRegel): number | null {
  const prijs = Number(actuelePrijs(r))
  const ink = r.product ? getal(r.product.inkoopprijs_ex) : null
  if (ink === null || !(prijs > 0)) return null
  return Math.round(((prijs - ink) / prijs) * 1000) / 10
}

/* ---------- Invoegen in een offerte (puur) ---------- */

const sleutelUo = (i: UoItem) => `${i.soort === 'optie' ? 'optie' : 'uitgangspunt'}\u0000${i.titel.trim()}\u0000${i.tekst.trim()}`
const sleutelWa = (i: { omschrijving?: string; toelichting?: string }) => `${(i.omschrijving ?? '').trim()}\u0000${(i.toelichting ?? '').trim()}`

export type InvoegResultaat = {
  /** Alle regels na invoegen (bestaande eerst, nieuwe erachter) */
  regels: RegelItem[]
  uoItems: UoItem[]
  waItems: PakketWaItem[]
  /** Alleen wat er nieuw bij komt */
  nieuweRegels: RegelItem[]
  nieuweUo: UoItem[]
  nieuweWa: PakketWaItem[]
}

/** Eén lege startregel (zoals een nieuwe offerte die heeft) telt niet als bestaande regel. */
function alleenLegeStartregel(regels: RegelItem[]): boolean {
  return regels.length === 1 && !String(regels[0]?.omschrijving ?? '').trim() && !Number(regels[0]?.prijs) && !regels[0]?.product_id
}

/**
 * Voegt een pakket toe aan een offerte. Bestaande regels blijven staan; de nieuwe komen erachter,
 * met de actuele productprijs en btw (geen prijs = 0, dan blokkeert "Nog N prijzen invullen" het versturen).
 * Uitgangspunten, opties en werkafspraken met dezelfde titel en tekst worden overgeslagen.
 */
export function pakketInvoegen(opts: {
  pakket: Pick<Pakket, 'regels' | 'uo_items' | 'wa_items'>
  /** Aantal per regelindex van het pakket (voor regels met "aantal vragen") */
  aantallen?: Record<number, number>
  regels: RegelItem[]
  uoItems: UoItem[]
  waItems: PakketWaItem[]
}): InvoegResultaat {
  const { pakket, aantallen = {} } = opts
  const nieuweRegels: RegelItem[] = pakket.regels.map((r, i) => {
    const p = r.product_id != null ? r.product ?? null : null
    const aantalRaw = aantallen[i]
    const aantal = Number.isFinite(aantalRaw) && aantalRaw >= 0 ? aantalRaw : Number(r.aantal)
    const omschrijving = r.omschrijving.trim() || (p ? (p.omschrijving ?? '').trim() || p.naam : '')
    const prijs = p ? getal(p.verkoopprijs_ex) : r.prijs
    const regel: RegelItem = {
      omschrijving,
      beschrijving: r.beschrijving ?? '',
      aantal,
      prijs: prijs === null ? 0 : rond2(prijs),
      btw: p ? (getal(p.btw_pct) ?? 21) : r.btw,
    }
    if (p) {
      regel.product_id = p.id
      const ink = getal(p.inkoopprijs_ex)
      if (ink !== null) regel.inkoop_ex = ink
    }
    return regel
  })
  const basis = alleenLegeStartregel(opts.regels) ? [] : opts.regels

  const bestaandUo = new Set(opts.uoItems.map(sleutelUo))
  const nieuweUo: UoItem[] = []
  for (const item of pakket.uo_items ?? []) {
    const k = sleutelUo(item)
    if (bestaandUo.has(k)) continue
    bestaandUo.add(k)
    nieuweUo.push({ ...item })
  }
  const bestaandWa = new Set(opts.waItems.map(sleutelWa))
  const nieuweWa: PakketWaItem[] = []
  for (const item of pakket.wa_items ?? []) {
    const k = sleutelWa(item)
    if (bestaandWa.has(k)) continue
    bestaandWa.add(k)
    nieuweWa.push({ ...item })
  }
  return {
    regels: [...basis, ...nieuweRegels],
    uoItems: [...opts.uoItems, ...nieuweUo],
    waItems: [...opts.waItems, ...nieuweWa],
    nieuweRegels, nieuweUo, nieuweWa,
  }
}

/** "7 regels, 3 uitgangspunten, 1 optie en 2 werkafspraken" */
export function invoegSamenvatting(r: Pick<InvoegResultaat, 'nieuweRegels' | 'nieuweUo' | 'nieuweWa'>): string {
  const n = (aantal: number, een: string, meer: string) => `${aantal} ${aantal === 1 ? een : meer}`
  const up = r.nieuweUo.filter(i => i.soort !== 'optie').length
  const op = r.nieuweUo.filter(i => i.soort === 'optie').length
  const delen = [
    n(r.nieuweRegels.length, 'regel', 'regels'),
    up ? n(up, 'uitgangspunt', 'uitgangspunten') : null,
    op ? n(op, 'optie', 'opties') : null,
    r.nieuweWa.length ? n(r.nieuweWa.length, 'werkafspraak', 'werkafspraken') : null,
  ].filter(Boolean) as string[]
  return delen.length > 1 ? `${delen.slice(0, -1).join(', ')} en ${delen[delen.length - 1]}` : delen[0]
}

/** pakket_ids van een offerte (intern, voor statistiek): lijst van pakket-id's in volgorde van invoegen. */
export function leesPakketIds(raw: unknown): number[] {
  let arr: unknown[] = []
  if (Array.isArray(raw)) arr = raw
  else if (typeof raw === 'string') { try { const p = JSON.parse(raw); if (Array.isArray(p)) arr = p } catch {} }
  return arr.map(Number).filter(n => Number.isInteger(n) && n > 0).slice(0, 100)
}
