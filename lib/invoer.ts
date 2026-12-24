/**
 * Kleine aanvullingen op lib/validatie.ts voor API-routes.
 *
 * Patroon:
 *   const body = await leesJson(req)
 *   if (!body.ok) return body.antwoord
 *   const v = valideer(() => ({ titel: tekst(body.data.titel, { veld: 'Titel', max: 200 }) }))
 *   if (!v.ok) return v.antwoord            // 400 met Nederlandse melding
 */
import { NextResponse } from 'next/server'
import { parseId, ValidatieFout, validatieAntwoord } from '@/lib/validatie'

/** Optioneel ID uit de body: leeg → null, anders een geldig positief geheel getal (anders ValidatieFout). */
export function optioneelId(waarde: unknown, veld = 'id'): number | null {
  if (waarde === undefined || waarde === null || waarde === '') return null
  const n = parseId(waarde)
  if (!n) throw new ValidatieFout(veld, `${veld} is ongeldig`)
  return n
}

/** Verplicht ID uit de body (anders ValidatieFout). */
export function verplichtId(waarde: unknown, veld = 'id'): number {
  const n = optioneelId(waarde, veld)
  if (!n) throw new ValidatieFout(veld, `${veld} is verplicht`)
  return n
}

/** Voert validatie uit; een ValidatieFout wordt een 400-antwoord. */
export function valideer<T>(fn: () => T): { ok: true; data: T } | { ok: false; antwoord: NextResponse } {
  try {
    return { ok: true, data: fn() }
  } catch (err) {
    return { ok: false, antwoord: validatieAntwoord(err) }
  }
}

/**
 * Lijst met eenvoudige items (bv. werkafspraken: { omschrijving, toelichting, door }).
 * Laat de vorm ongemoeid, maar begrenst: alleen een array van platte objecten, maximaal `maxItems`,
 * waarden alleen tekst (max `maxTekst`), getal, boolean of null. Ontbrekend → [].
 */
export function itemLijst(
  waarde: unknown,
  opties: { veld?: string; maxItems?: number; maxTekst?: number } = {},
): Record<string, string | number | boolean | null>[] {
  const veld = opties.veld ?? 'lijst'
  const maxItems = opties.maxItems ?? 200
  const maxTekst = opties.maxTekst ?? 5_000
  if (waarde === undefined || waarde === null) return []
  if (!Array.isArray(waarde)) throw new ValidatieFout(veld, `${veld} is ongeldig`)
  if (waarde.length > maxItems) throw new ValidatieFout(veld, `${veld} bevat te veel items (maximaal ${maxItems})`)
  return waarde.map((item, i) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new ValidatieFout(veld, `${veld}: item ${i + 1} is ongeldig`)
    const uit: Record<string, string | number | boolean | null> = {}
    const sleutels = Object.keys(item)
    if (sleutels.length > 30) throw new ValidatieFout(veld, `${veld}: item ${i + 1} is ongeldig`)
    for (const k of sleutels) {
      const w = (item as Record<string, unknown>)[k]
      if (k.length > 50) throw new ValidatieFout(veld, `${veld}: item ${i + 1} is ongeldig`)
      if (typeof w === 'string') {
        if (w.length > maxTekst) throw new ValidatieFout(veld, `${veld}: tekst in item ${i + 1} is te lang (maximaal ${maxTekst} tekens)`)
        uit[k] = w
      } else if (typeof w === 'number') {
        if (!Number.isFinite(w)) throw new ValidatieFout(veld, `${veld}: item ${i + 1} is ongeldig`)
        uit[k] = w
      } else if (typeof w === 'boolean' || w === null) {
        uit[k] = w
      } else if (w !== undefined) {
        throw new ValidatieFout(veld, `${veld}: item ${i + 1} is ongeldig`)
      }
    }
    return uit
  })
}

/** Optionele link: leeg → null, anders alleen een http(s)-URL (geen javascript: e.d.). */
export function optioneleUrl(waarde: unknown, veld = 'link'): string | null {
  if (waarde === undefined || waarde === null || waarde === '') return null
  if (typeof waarde !== 'string' || waarde.length > 2000) throw new ValidatieFout(veld, `${veld} is ongeldig`)
  const s = waarde.trim()
  if (!s) return null
  try {
    const u = new URL(s)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error()
  } catch {
    throw new ValidatieFout(veld, `${veld} moet een geldige http(s)-link zijn`)
  }
  return s
}
