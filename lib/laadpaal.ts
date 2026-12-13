/* ============================================================
   Laadpaal-offerte — gedeeld tussen server en client (geen database).
   Een offerte met een regel uit de productlijst (product_id) in de categorie
   'laadpaal' die een geldige productfoto heeft, krijgt een omslag met die foto
   en een blok met de specificaties. Alleen publieke productvelden (nooit
   inkoop, leverancier of interne notities).
   ============================================================ */

import { fotoUrlGeldig, leesPubliekProduct, productNaam, type Foto, type PubliekProduct } from '@/lib/thuisbatterij'

/** Wat de offertepagina van de laadpaal gebruikt (alleen door de server gezet: laadpaalVoorWeergave). */
export type LaadpaalWeergave = { product: PubliekProduct }

/** Product-id's van de regels, in de volgorde van de offerte. */
export function regelProductIds(regels: unknown): number[] {
  const lijst = Array.isArray(regels) ? regels : []
  const ids: number[] = []
  for (const r of lijst) {
    const n = Number((r as any)?.product_id)
    if (Number.isInteger(n) && n > 0 && !ids.includes(n)) ids.push(n)
  }
  return ids
}

/** Laadpaal met een geldige foto: alleen dan krijgt de offerte de laadpaal-omslag. */
export function isLaadpaalMetFoto(p: PubliekProduct | null | undefined): p is PubliekProduct {
  return !!p && p.categorie === 'laadpaal' && !!p.foto_url && fotoUrlGeldig(p.foto_url)
}

/** Eerste regel (in offertevolgorde) met een laadpaal-product dat een foto heeft. */
export function kiesLaadpaal(ids: number[], producten: Map<number, PubliekProduct>): PubliekProduct | null {
  for (const id of ids) {
    const p = producten.get(id)
    if (isLaadpaalMetFoto(p)) return p
  }
  return null
}

export function leesLaadpaal(v: unknown): LaadpaalWeergave | null {
  let b: any = v
  if (typeof v === 'string') { try { b = JSON.parse(v) } catch { return null } }
  const p = leesPubliekProduct(b?.product)
  return isLaadpaalMetFoto(p) ? { product: p } : null
}

/**
 * Omslagfoto. Een foto die transparant kan zijn (png, webp, avif, svg) staat vrijstaand naast
 * de tekst, zoals de productrenders bij de thuisbatterij; een gewone foto (jpg) vult de omslag.
 */
export function laadpaalOmslag(p: PubliekProduct): Foto {
  const url = p.foto_url!
  const vrijstaand = /\.(png|webp|avif|svg)(\?|#|$)/i.test(url)
  return { url, alt: p.foto_alt || productNaam(p), ...(vrijstaand ? { vrijstaand: true } : {}) }
}

/** "Zaptec Go 2" (merk en model, zonder variant). */
export const laadpaalNaam = (p: PubliekProduct) => [p.merk, p.model].filter(Boolean).join(' ')
