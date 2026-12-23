/* ============================================================
   Bedragen invoeren in Nederlandse notatie — één parser voor het hele CRM.
   Puur (geen imports), dus bruikbaar in client én server.

   Geaccepteerd (met of zonder €, spaties of "EUR"):
     1.234,56   1234,56   1234.56   1.234   1 234,56   € 1.234,56   -12,50
     1,234.56 (Engelse notatie, alleen als zowel punt als komma voorkomen)
   Geweigerd (met melding): 1.23.4   1,2,3   12,3,4   abc   1.234,5,6   12€34

   Waarom: "1.234,56".replace(',', '.') werd "1.234.56" en parseFloat las daar 1,234 van
   (= € 1,23). Een punt met precies drie cijfers erachter is in het Nederlands een duizendtal.
   ============================================================ */

export type BedragResultaat =
  | { ok: true; waarde: number; leeg: false }
  | { ok: true; waarde: null; leeg: true }
  | { ok: false; fout: string; leeg: false }

const DUIZEND_PUNT = /^\d{1,3}(\.\d{3})+$/            // 1.234  1.234.567
const DUIZEND_PUNT_DEC = /^\d{1,3}(\.\d{3})+,\d+$/    // 1.234,56
const DUIZEND_KOMMA_DEC = /^\d{1,3}(,\d{3})+\.\d+$/   // 1,234.56
const ALLEEN_KOMMA = /^\d*,\d+$/                       // 1234,56  ,5
const ALLEEN_PUNT = /^\d*\.\d+$/                       // 1234.56  .5
const HEEL = /^\d+$/

/**
 * Leest een bedrag (of ander decimaal getal) zoals een Nederlandse gebruiker het typt.
 * Lege invoer is geldig maar `leeg` — de aanroeper bepaalt of dat mag.
 */
export function leesBedrag(invoer: unknown, opties: { negatiefToegestaan?: boolean; naam?: string } = {}): BedragResultaat {
  const naam = opties.naam ?? 'Bedrag'
  if (invoer === null || invoer === undefined) return { ok: true, waarde: null, leeg: true }
  if (typeof invoer === 'number') {
    if (!Number.isFinite(invoer)) return { ok: false, fout: `${naam} is geen geldig getal`, leeg: false }
    if (invoer < 0 && !opties.negatiefToegestaan) return { ok: false, fout: `${naam} mag niet negatief zijn`, leeg: false }
    return { ok: true, waarde: invoer, leeg: false }
  }
  let s = String(invoer)
    .replace(/[\s\u00a0\u202f]/g, '')   // spaties, ook harde spaties uit kopieerwerk
    .replace(/^€|€$/g, '')
    .replace(/^eur|eur$/i, '')
  if (s === '') return { ok: true, waarde: null, leeg: true }
  let negatief = false
  if (/^[-−]/.test(s)) { negatief = true; s = s.slice(1) }
  s = s.replace(/^€/, '')                // "-€ 12,50"
  if (s === '') return { ok: false, fout: `${naam} is geen geldig bedrag`, leeg: false }

  let genormaliseerd: string | null = null
  if (HEEL.test(s)) genormaliseerd = s
  else if (DUIZEND_PUNT_DEC.test(s)) genormaliseerd = s.replace(/\./g, '').replace(',', '.')
  else if (DUIZEND_KOMMA_DEC.test(s)) genormaliseerd = s.replace(/,/g, '')
  else if (ALLEEN_KOMMA.test(s)) genormaliseerd = s.replace(',', '.')
  else if (DUIZEND_PUNT.test(s) && !/^0/.test(s)) genormaliseerd = s.replace(/\./g, '') // 1.234 = duizendtal
  else if (ALLEEN_PUNT.test(s)) genormaliseerd = s

  if (genormaliseerd === null) {
    return { ok: false, fout: `${naam} "${String(invoer).trim()}" is geen geldig bedrag — gebruik bijvoorbeeld 1.234,56 of 1234,56`, leeg: false }
  }
  const n = Number(genormaliseerd) * (negatief ? -1 : 1)
  if (!Number.isFinite(n)) return { ok: false, fout: `${naam} is geen geldig bedrag`, leeg: false }
  if (n < 0 && !opties.negatiefToegestaan) return { ok: false, fout: `${naam} mag niet negatief zijn`, leeg: false }
  return { ok: true, waarde: n === 0 ? 0 : n, leeg: false }
}

/** Kort: getal of null (leeg of ongeldig). Gebruik `leesBedrag` als je de melding nodig hebt. */
export function parseBedrag(invoer: unknown, opties: { negatiefToegestaan?: boolean } = {}): number | null {
  const r = leesBedrag(invoer, opties)
  return r.ok && !r.leeg ? r.waarde : null
}

/** Afronden op hele centen (zonder 1.005-afrondingsfout). */
export function rondCenten(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100
}

/** Getal → invoertekst in Nederlandse notatie: 1234.5 → "1.234,50"; hele bedragen zonder ",00" als `kort`. */
export function bedragInvoerTekst(n: number | null | undefined, opties: { kort?: boolean } = {}): string {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return ''
  const geheel = Number.isInteger(Number(n))
  return new Intl.NumberFormat('nl-NL', {
    minimumFractionDigits: opties.kort && geheel ? 0 : 2,
    maximumFractionDigits: 4,
    useGrouping: true,
  }).format(Number(n))
}
