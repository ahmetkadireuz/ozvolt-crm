/**
 * Kleine invoervalidatie-helpers (geen Zod: houdt de bundel klein).
 * Puur bestand (geen server-imports), dus ook bruikbaar in tests.
 *
 * Patroon in een route:
 *   const body = await leesJson(req)
 *   if (!body.ok) return body.antwoord            // 400/413 met generieke melding
 *   const naam = tekst(body.data.naam, { max: 200 })
 */
import { timingSafeEqual, createHash } from 'node:crypto'
import { NextResponse } from 'next/server'

/** Standaard maximale grootte van een JSON-body (1 MB). */
export const MAX_JSON_BYTES = 1_000_000
/** Maximale lengte van een vrije omschrijving / notitie. */
export const MAX_OMSCHRIJVING = 5_000

export class ValidatieFout extends Error {
  constructor(public veld: string, bericht: string) {
    super(bericht)
  }
}

type LeesResultaat<T> = { ok: true; data: T } | { ok: false; antwoord: NextResponse }

/**
 * Leest een JSON-body met een maximale grootte. Geeft altijd een object terug
 * (een array of iets anders dan een object is een 400).
 */
export async function leesJson<T = Record<string, unknown>>(
  req: Request,
  opties: { maxBytes?: number; magArray?: boolean } = {},
): Promise<LeesResultaat<T>> {
  const max = opties.maxBytes ?? MAX_JSON_BYTES
  const lengte = Number(req.headers.get('content-length') ?? '0')
  if (lengte > max) {
    return { ok: false, antwoord: NextResponse.json({ error: 'Verzoek is te groot' }, { status: 413 }) }
  }
  let ruw: string
  try {
    ruw = await req.text()
  } catch {
    return { ok: false, antwoord: NextResponse.json({ error: 'Ongeldig verzoek' }, { status: 400 }) }
  }
  if (Buffer.byteLength(ruw, 'utf8') > max) {
    return { ok: false, antwoord: NextResponse.json({ error: 'Verzoek is te groot' }, { status: 413 }) }
  }
  let data: unknown
  try {
    data = ruw ? JSON.parse(ruw) : {}
  } catch {
    return { ok: false, antwoord: NextResponse.json({ error: 'Ongeldige JSON' }, { status: 400 }) }
  }
  const isObject = data !== null && typeof data === 'object'
  if (!isObject || (Array.isArray(data) && !opties.magArray)) {
    return { ok: false, antwoord: NextResponse.json({ error: 'Ongeldig verzoek' }, { status: 400 }) }
  }
  return { ok: true, data: data as T }
}

/** Antwoord voor een ValidatieFout (of een andere fout: generiek). */
export function validatieAntwoord(err: unknown): NextResponse {
  if (err instanceof ValidatieFout) {
    return NextResponse.json({ error: err.message, veld: err.veld }, { status: 400 })
  }
  console.error('[validatie] onverwachte fout', err)
  return NextResponse.json({ error: 'Er ging iets mis' }, { status: 500 })
}

type TekstOpties = { veld?: string; max?: number; min?: number; verplicht?: boolean }

/**
 * Tekst: trimt, begrenst lengte. Leeg/ontbrekend → '' (of fout als verplicht).
 * Te lang → fout (niet stil afkappen: dan weet de gebruiker het).
 */
export function tekst(waarde: unknown, opties: TekstOpties = {}): string {
  const veld = opties.veld ?? 'tekst'
  const max = opties.max ?? 500
  if (waarde === undefined || waarde === null) {
    if (opties.verplicht) throw new ValidatieFout(veld, `${veld} is verplicht`)
    return ''
  }
  if (typeof waarde !== 'string' && typeof waarde !== 'number') {
    throw new ValidatieFout(veld, `${veld} is ongeldig`)
  }
  const s = String(waarde).trim()
  if (opties.verplicht && !s) throw new ValidatieFout(veld, `${veld} is verplicht`)
  if (opties.min && s.length < opties.min) throw new ValidatieFout(veld, `${veld} is te kort (minimaal ${opties.min} tekens)`)
  if (s.length > max) throw new ValidatieFout(veld, `${veld} is te lang (maximaal ${max} tekens)`)
  return s
}

/** Optionele tekst: '' → null. */
export function tekstOfNull(waarde: unknown, opties: TekstOpties = {}): string | null {
  const s = tekst(waarde, opties)
  return s ? s : null
}

type GetalOpties = { veld?: string; min?: number; max?: number; geheel?: boolean; verplicht?: boolean }

/** Getal (ook '12,50' als tekst). Ontbrekend → null (of fout als verplicht). */
export function getal(waarde: unknown, opties: GetalOpties = {}): number | null {
  const veld = opties.veld ?? 'getal'
  if (waarde === undefined || waarde === null || waarde === '') {
    if (opties.verplicht) throw new ValidatieFout(veld, `${veld} is verplicht`)
    return null
  }
  const n = typeof waarde === 'number' ? waarde : typeof waarde === 'string' ? Number(waarde.replace(',', '.')) : NaN
  if (!Number.isFinite(n)) throw new ValidatieFout(veld, `${veld} is geen geldig getal`)
  if (opties.geheel && !Number.isInteger(n)) throw new ValidatieFout(veld, `${veld} moet een geheel getal zijn`)
  if (opties.min !== undefined && n < opties.min) throw new ValidatieFout(veld, `${veld} is te klein`)
  if (opties.max !== undefined && n > opties.max) throw new ValidatieFout(veld, `${veld} is te groot`)
  return n
}

/** Positief geheel ID (uit URL of body). Ongeldig → null. */
export function parseId(waarde: unknown): number | null {
  const s = String(waarde ?? '')
  if (!/^\d{1,10}$/.test(s)) return null
  const n = parseInt(s, 10)
  return n > 0 && n <= 2_147_483_647 ? n : null
}

export function isGeldigEmail(email: string): boolean {
  return email.length <= 254 && /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/.test(email)
}

/** E-mail: '' mag (tenzij verplicht), anders moet het geldig zijn. Lowercase niet afdwingen. */
export function email(waarde: unknown, opties: { veld?: string; verplicht?: boolean } = {}): string {
  const veld = opties.veld ?? 'e-mail'
  const s = tekst(waarde, { veld, max: 254, verplicht: opties.verplicht })
  if (s && !isGeldigEmail(s)) throw new ValidatieFout(veld, `${veld} is geen geldig e-mailadres`)
  return s
}

export function isGeldigTelefoon(tel: string): boolean {
  return /^\+?[0-9 ()./-]{6,25}$/.test(tel) && (tel.match(/\d/g)?.length ?? 0) >= 6
}

export function telefoon(waarde: unknown, opties: { veld?: string; verplicht?: boolean } = {}): string {
  const veld = opties.veld ?? 'telefoon'
  const s = tekst(waarde, { veld, max: 25, verplicht: opties.verplicht })
  if (s && !isGeldigTelefoon(s)) throw new ValidatieFout(veld, `${veld} is geen geldig telefoonnummer`)
  return s
}

/** Waarde moet in een vaste lijst staan (voor statussen, kolomnamen, sorteringen). */
export function keuze<T extends string>(waarde: unknown, toegestaan: readonly T[], opties: { veld?: string; standaard?: T } = {}): T {
  if ((waarde === undefined || waarde === null || waarde === '') && opties.standaard !== undefined) return opties.standaard
  if (typeof waarde === 'string' && (toegestaan as readonly string[]).includes(waarde)) return waarde as T
  throw new ValidatieFout(opties.veld ?? 'keuze', `${opties.veld ?? 'keuze'} is ongeldig`)
}

/** Datum als 'JJJJ-MM-DD' (of leeg → null). */
export function datum(waarde: unknown, opties: { veld?: string; verplicht?: boolean } = {}): string | null {
  const veld = opties.veld ?? 'datum'
  const s = tekst(waarde, { veld, max: 10, verplicht: opties.verplicht })
  if (!s) return null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) throw new ValidatieFout(veld, `${veld} is geen geldige datum`)
  return s
}

/**
 * Vergelijkt twee geheimen in constante tijd (geen timing-lek op de lengte:
 * beide eerst gehasht naar 32 bytes). Leeg geheim → altijd false.
 */
export function gelijkGeheim(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false
  const ha = createHash('sha256').update(a, 'utf8').digest()
  const hb = createHash('sha256').update(b, 'utf8').digest()
  return timingSafeEqual(ha, hb)
}

/**
 * Alleen een relatief, eigen pad (voor ?next= en ?terug=). Anders de standaard.
 * Blokkeert '//evil.com', '/\\evil.com', 'https://…', 'javascript:' en controletekens.
 */
export function veiligPad(waarde: unknown, standaard = '/'): string {
  if (typeof waarde !== 'string') return standaard
  const s = waarde.trim()
  if (!s.startsWith('/') || s.startsWith('//') || s.startsWith('/\\')) return standaard
  if (/[\u0000-\u001f\u007f\\]/.test(s)) return standaard
  if (s.length > 500) return standaard
  return s
}
