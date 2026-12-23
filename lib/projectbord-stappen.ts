import { STAPPEN, type StapSleutel } from '@/lib/project-dossier'
import { STAP_VOOR_STATUS, type ProjectStatus } from '@/lib/projectstatus'

/* ============================================================
   Waar staat een project in de 8 stappen? Pure functies (geen queries), zodat
   de projectpagina (app/klussen/[id]) en het projectbord precies
   dezelfde afleiding gebruiken.

   Regel (zoals lib/projectstatus.ts): stappen lopen alleen vooruit.
   "verste" = de verste stap die klaar is, of die de projectstatus al
   impliceert (STAP_VOOR_STATUS). Alles t/m verste telt als gepasseerd;
   de huidige stap is de eerste die daarna nog open is.
   ============================================================ */

export type StapKlaar = Record<StapSleutel, boolean>

export function stapStand(klaar: StapKlaar, status: string | null | undefined): { verste: number; eersteOpen: number } {
  let verste = Math.max(0, STAP_VOOR_STATUS[status as ProjectStatus] ?? 0)
  STAPPEN.forEach((s, i) => { if (klaar[s.sleutel]) verste = Math.max(verste, i) })
  const eersteOpen = STAPPEN.findIndex((s, i) => !(klaar[s.sleutel] || i <= verste))
  return { verste, eersteOpen }
}

/* ── Projectbord ─────────────────────────────────────────────────────────── */

/** Na zoveel dagen in dezelfde stap: signaal "loopt vast" */
export const LOOPT_VAST_DAGEN = 14
/** Afgeronde projecten staan nog zoveel dagen op het bord (stap nazorg) */
export const NAZORG_ZICHTBAAR_DAGEN = 30

export type BordFeiten = {
  status: string
  gebeldStatus: string | null
  klaar: StapKlaar
  /** Wanneer het project elke stap in ging (ISO of 'JJJJ-MM-DD'), voor zover bekend */
  sinds: Partial<Record<StapSleutel, string | null>>
}

/**
 * Kolom op het bord (index in STAPPEN), of null als het project niet op het bord hoort
 * (alle stappen klaar). De stap is de huidige stap van de projectpagina, met één verfijning:
 * een nieuwe aanvraag die nog niet is opgepakt (niet gebeld, geen schouwing) staat in
 * "Aanvraag"; is er gebeld, dan staat hij in "Schouwing".
 */
export function bordStap(f: BordFeiten): number | null {
  const { eersteOpen } = stapStand(f.klaar, f.status)
  if (eersteOpen < 0) return null
  if (eersteOpen === 1 && f.status === 'nieuw' && !f.klaar.schouwing && (!f.gebeldStatus || f.gebeldStatus === 'niet_gebeld')) return 0
  return eersteOpen
}

/** Hele dagen tussen een datum en nu (NL-kalenderdagen), of null. */
export function dagenSinds(v: string | null | undefined, nu: Date = new Date()): number | null {
  if (!v) return null
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T12:00:00Z` : v)
  if (!Number.isFinite(d.getTime())) return null
  const dag = (x: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam' }).format(x)
  const a = Date.parse(`${dag(d)}T00:00:00Z`), b = Date.parse(`${dag(nu)}T00:00:00Z`)
  return Math.max(0, Math.round((b - a) / 86400000))
}

/** Laatste (meest recente) datum uit een lijst, of null. */
export function laatste(...datums: (string | null | undefined)[]): string | null {
  let best: { t: number; v: string } | null = null
  for (const v of datums) {
    if (!v) continue
    const t = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T12:00:00Z` : v)
    if (Number.isFinite(t) && (!best || t > best.t)) best = { t, v }
  }
  return best?.v ?? null
}
