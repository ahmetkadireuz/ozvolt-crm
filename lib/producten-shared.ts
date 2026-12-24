/* ============================================================
   Productlijst — gedeeld tussen server en client (geen database).
   Inkoopprijs, leverancier, interne notities en marge zijn alleen
   voor de rol 'eigenaar' (productVoorRol). Die velden gaan nooit
   naar klant, PDF, mail, portaal of Moneybird.
   ============================================================ */

import { leesSpecs } from '@/lib/thuisbatterij'

type SessieMetRol = { rol?: unknown } | null | undefined

export const PRODUCT_CATEGORIEEN = [
  { waarde: 'thuisbatterij', label: 'Thuisbatterijen' },
  { waarde: 'omvormer', label: 'Omvormers' },
  { waarde: 'installatiepakket', label: 'Installatiepakketten' },
  { waarde: 'laadpaal', label: 'Laadpalen' },
  { waarde: 'materiaal', label: 'Materiaal' },
  { waarde: 'overig', label: 'Overig' },
] as const

export type ProductCategorie = (typeof PRODUCT_CATEGORIEEN)[number]['waarde']
export const CATEGORIE_WAARDEN = PRODUCT_CATEGORIEEN.map(c => c.waarde) as string[]

export type Rol = 'eigenaar' | string

export type Product = {
  id: number
  categorie: ProductCategorie
  merk: string
  model: string
  omschrijving: string | null
  variant: string | null
  capaciteit_kwh: number | null
  omvormer_geintegreerd: boolean | null
  leverancier?: string | null
  inkoopprijs_ex?: number | null
  verkoopprijs_ex: number | null
  btw_pct: number
  garantie_jaren: number | null
  actief: boolean
  notities_intern?: string | null
  /** Specificaties uit de officiële datasheet (zie SPEC_VELDEN in lib/thuisbatterij.ts) */
  specs: Record<string, string>
  foto_url: string | null
  foto_alt: string | null
  /** Bron van de specificaties, bv. "AlphaESS datasheet v1.3, 2025" */
  datasheet_bron: string | null
  aangemaakt_op: string
  bijgewerkt_op: string
  /** Berekend, alleen voor eigenaar */
  marge_ex?: number | null
  marge_pct?: number | null
  /** Staat in minstens één offerte (dan niet hard verwijderen) */
  in_offerte?: boolean
}

/** Rol uit de sessie; zolang er nog geen rol in de sessie staat, is iedere ingelogde gebruiker eigenaar. */
export function rolUitSessie(session: SessieMetRol | object): Rol {
  const rol = (session as SessieMetRol)?.rol
  return typeof rol === 'string' && rol.trim() ? rol.trim() : 'eigenaar'
}

export const isEigenaar = (rol: Rol) => rol === 'eigenaar'

/** Inkoop en marge zien: eigenaar en meekijk (boekhouder). Wijzigen blijft alleen voor de eigenaar. */
export const magMargesZien = (rol: Rol) => rol === 'eigenaar' || rol === 'meekijk'

const getal = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}
const rond2 = (n: number) => Math.round(n * 100) / 100

/** Marge (bedrag en % van de verkoopprijs ex btw), of null als een prijs ontbreekt. */
export function berekenMarge(inkoop: unknown, verkoop: unknown): { marge_ex: number | null; marge_pct: number | null } {
  const i = getal(inkoop), v = getal(verkoop)
  if (i === null || v === null) return { marge_ex: null, marge_pct: null }
  const m = rond2(v - i)
  return { marge_ex: m, marge_pct: v > 0 ? Math.round((m / v) * 1000) / 10 : null }
}

/** Databaserij → net productobject (getallen als number). */
function normaliseer(r: any): Product {
  return {
    id: Number(r.id),
    categorie: r.categorie,
    merk: r.merk ?? '',
    model: r.model ?? '',
    omschrijving: r.omschrijving ?? null,
    variant: r.variant ?? null,
    capaciteit_kwh: getal(r.capaciteit_kwh),
    omvormer_geintegreerd: r.omvormer_geintegreerd ?? null,
    leverancier: r.leverancier ?? null,
    inkoopprijs_ex: getal(r.inkoopprijs_ex),
    verkoopprijs_ex: getal(r.verkoopprijs_ex),
    btw_pct: getal(r.btw_pct) ?? 21,
    garantie_jaren: getal(r.garantie_jaren),
    actief: r.actief !== false,
    notities_intern: r.notities_intern ?? null,
    specs: leesSpecs(r.specs),
    foto_url: r.foto_url ?? null,
    foto_alt: r.foto_alt ?? null,
    datasheet_bron: r.datasheet_bron ?? null,
    aangemaakt_op: r.aangemaakt_op ? new Date(r.aangemaakt_op).toISOString() : '',
    bijgewerkt_op: r.bijgewerkt_op ? new Date(r.bijgewerkt_op).toISOString() : '',
    ...(r.in_offerte !== undefined ? { in_offerte: !!r.in_offerte } : {}),
  }
}

/**
 * Product zoals het naar de client mag: eigenaar krijgt inkoop, leverancier,
 * interne notities en marge; elke andere rol krijgt die velden niet (ook niet als null).
 */
export function productVoorRol(product: any, rol: Rol): Product {
  const p = normaliseer(product)
  // Eigenaar én meekijk (boekhouder) zien inkoop en marge
  if (magMargesZien(rol)) return { ...p, ...berekenMarge(p.inkoopprijs_ex, p.verkoopprijs_ex) }
  const { inkoopprijs_ex: _i, leverancier: _l, notities_intern: _n, marge_ex: _m, marge_pct: _mp, ...rest } = p
  return rest
}

/* ---------- Offerteregels ---------- */

/** Interne velden in een offerteregel (regel-JSON) die nooit naar de klant mogen. bron = 'schouwing' (label in de editor). */
export const INTERNE_REGELVELDEN = ['product_id', 'inkoop_ex', 'bron'] as const

/** Offerteregel zonder interne velden (product_id, inkoop_ex, bron). */
export function regelVoorKlant<T extends Record<string, any>>(r: T): Omit<T, 'product_id' | 'inkoop_ex' | 'bron'> {
  if (!r || typeof r !== 'object') return r
  const { product_id: _p, inkoop_ex: _i, bron: _b, ...rest } = r as any
  return rest
}

/** Offerteregel voor een rol: alleen de eigenaar ziet de inkoopprijs (product_id blijft voor de koppeling). */
export function regelVoorRol<T extends Record<string, any>>(r: T, rol: Rol): T {
  if (magMargesZien(rol) || !r || typeof r !== 'object') return r
  const { inkoop_ex: _i, ...rest } = r as any
  return rest
}

/**
 * Bij het opslaan van offerteregels: alleen de eigenaar mag inkoop_ex meesturen.
 * Voor andere rollen (die de inkoop niet zien) blijft de eerder bewaarde inkoop van
 * dezelfde productregel staan, zodat opslaan de inkoop niet wist.
 */
export function bewaarInkoopInRegels(nieuw: any[], oud: any[], rol: Rol): any[] {
  const oudeInkoop = new Map<string, number>()
  for (const r of Array.isArray(oud) ? oud : []) {
    if (r?.product_id != null && getal(r.inkoop_ex) !== null && !oudeInkoop.has(String(r.product_id))) {
      oudeInkoop.set(String(r.product_id), getal(r.inkoop_ex)!)
    }
  }
  return nieuw.map(r => {
    if (!r || typeof r !== 'object') return r
    const pid = r.product_id != null && r.product_id !== '' ? Number(r.product_id) : null
    const { product_id: _p, inkoop_ex: _i, bron, ...ruw } = r
    // bron: alleen de bekende interne markering bewaren (label "uit schouwing" in de editor)
    const rest = bron === 'schouwing' ? { ...ruw, bron } : ruw
    if (pid === null || !Number.isFinite(pid)) return rest
    const inkoop = isEigenaar(rol) ? getal(r.inkoop_ex) : (oudeInkoop.get(String(pid)) ?? null)
    return { ...rest, product_id: pid, ...(inkoop !== null ? { inkoop_ex: inkoop } : {}) }
  })
}

/** Inkoop en marge over de productregels van een offerte (regels met inkoop_ex). */
export function margeOverRegels(regels: any[]): { aantalRegels: number; inkoop: number; verkoop: number; marge: number; margePct: number | null; zonderInkoop: number } {
  let inkoop = 0, verkoop = 0, aantalRegels = 0, zonderInkoop = 0
  for (const r of Array.isArray(regels) ? regels : []) {
    if (r?.product_id == null) continue
    const i = getal(r.inkoop_ex)
    if (i === null) { zonderInkoop++; continue }
    const aantal = Number(r.aantal ?? 0)
    aantalRegels++
    inkoop += aantal * i
    verkoop += aantal * Number(r.prijs ?? 0)
  }
  const marge = rond2(verkoop - inkoop)
  return { aantalRegels, inkoop: rond2(inkoop), verkoop: rond2(verkoop), marge, margePct: verkoop > 0 ? Math.round((marge / verkoop) * 1000) / 10 : null, zonderInkoop }
}

