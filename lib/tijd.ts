// Eén set datum/tijd-helpers voor het hele CRM (server én browser).
//
// Waarom: Vercel draait in UTC, de browser in Nederland. Zonder vaste tijdzone verschillen
// datums/tijden tussen server en browser (React-hydratiefouten #418/#425) en werden
// agenda-tijden als UTC opgeslagen (10:00 ingevoerd → 11:00 getoond).
//
// Regels:
// - Opslaan: tijdstippen als TIMESTAMPTZ (een echt moment, UTC). Invoer uit een formulier
//   ("2026-12-20T10:00", lokale Nederlandse tijd) eerst omzetten met lokaalNaarDate().
// - Tonen: altijd via de format-functies hieronder; die rekenen vast in Europe/Amsterdam
//   (zomer- en wintertijd correct) en gebruiken eigen maand-/dagnamen, zodat de uitkomst
//   op de server en in elke browser letterlijk gelijk is.
// - Kalenderdatums (DATE-kolommen zoals factuurdatum) blijven kalenderdatums; datumSleutel()
//   geeft voor zowel een DATE als een tijdstip de Nederlandse dag als 'JJJJ-MM-DD'.

export const TZ = 'Europe/Amsterdam'

const MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december']
const MAANDEN_KORT = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']
const DAGEN = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag']
const DAGEN_KORT = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za']

export type DatumInvoer = Date | string | number | null | undefined

type Delen = { j: number; m: number; d: number; u: number; mi: number; wd: number }

let _fmt: Intl.DateTimeFormat | null = null
function fmt() {
  if (!_fmt) {
    _fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: TZ, hourCycle: 'h23',
      year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    })
  }
  return _fmt
}

const ALLEEN_DATUM = /^(\d{4})-(\d{2})-(\d{2})$/

/** Zet invoer om naar een Date. Een kale 'JJJJ-MM-DD' wordt 12:00 Nederlandse tijd op die dag (blijft dezelfde kalenderdag). */
export function naarDate(v: DatumInvoer): Date | null {
  if (v === null || v === undefined || v === '') return null
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v
  if (typeof v === 'string') {
    const m = ALLEEN_DATUM.exec(v)
    if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 11, 0, 0))
  }
  const d = new Date(v)
  return isNaN(d.getTime()) ? null : d
}

function delen(v: DatumInvoer): Delen | null {
  const d = naarDate(v)
  if (!d) return null
  const p: Record<string, number> = {}
  for (const x of fmt().formatToParts(d)) if (x.type !== 'literal') p[x.type] = Number(x.value)
  const j = p.year, m = p.month, dag = p.day
  return { j, m, d: dag, u: p.hour % 24, mi: p.minute, wd: new Date(Date.UTC(j, m - 1, dag)).getUTCDay() }
}

const twee = (n: number) => String(n).padStart(2, '0')

/** Verschil Nederlandse tijd t.o.v. UTC op dat moment, in minuten (60 in de winter, 120 in de zomer). */
export function amsterdamOffsetMinuten(d: Date): number {
  const p = delen(d)!
  const alsUtc = Date.UTC(p.j, p.m - 1, p.d, p.u, p.mi)
  return Math.round((alsUtc - Math.floor(d.getTime() / 60000) * 60000) / 60000)
}

/**
 * Nederlandse wandkloktijd → echt moment.
 * Accepteert 'JJJJ-MM-DDTHH:mm' (datetime-local), 'JJJJ-MM-DD HH:mm' of datum + tijd los.
 * Geeft null bij ongeldige invoer.
 */
export function lokaalNaarDate(datumOfDatumTijd: string, tijd?: string): Date | null {
  const s = tijd ? `${datumOfDatumTijd}T${tijd}` : datumOfDatumTijd
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec((s ?? '').trim())
  if (!m) return null
  const [j, mo, d, u, mi] = [+m[1], +m[2], +m[3], +m[4], +m[5]]
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || u > 23 || mi > 59) return null
  const wand = Date.UTC(j, mo - 1, d, u, mi)
  // Twee stappen: offset schatten en controleren (klopt ook rond de zomer-/winterwissel)
  let t = wand - amsterdamOffsetMinuten(new Date(wand)) * 60000
  t = wand - amsterdamOffsetMinuten(new Date(t)) * 60000
  const uit = new Date(t)
  return isNaN(uit.getTime()) ? null : uit
}

/** Moment → waarde voor <input type="datetime-local"> in Nederlandse tijd ('JJJJ-MM-DDTHH:mm'). */
export function naarLokaalInput(v: DatumInvoer): string {
  const p = delen(v)
  return p ? `${p.j}-${twee(p.m)}-${twee(p.d)}T${twee(p.u)}:${twee(p.mi)}` : ''
}

/** Nederlandse kalenderdag als 'JJJJ-MM-DD' (ook geschikt voor <input type="date">). */
export function datumSleutel(v: DatumInvoer): string {
  const p = delen(v)
  return p ? `${p.j}-${twee(p.m)}-${twee(p.d)}` : ''
}

/** Vandaag (Nederlandse kalenderdag) als 'JJJJ-MM-DD'. */
export function vandaagSleutel(nu: Date = new Date()): string {
  return datumSleutel(nu)
}

/** Tel dagen op bij een 'JJJJ-MM-DD' (kalenderrekenen, geen tijdzone-effecten). */
export function plusDagen(sleutel: string, n: number): string {
  const m = ALLEEN_DATUM.exec(sleutel)
  if (!m) return sleutel
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + n))
  return `${d.getUTCFullYear()}-${twee(d.getUTCMonth() + 1)}-${twee(d.getUTCDate())}`
}

/** Weekdag van een 'JJJJ-MM-DD': 0 = maandag … 6 = zondag. */
export function weekdagMa0(sleutel: string): number {
  const m = ALLEEN_DATUM.exec(sleutel)
  if (!m) return 0
  return (new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay() + 6) % 7
}

// ── Weergave ────────────────────────────────────────────────────────────────

/** 20-12-2026 — de standaard korte datumnotatie in het CRM. */
export function formatDatum(v: DatumInvoer, leeg = ''): string {
  const p = delen(v)
  return p ? `${twee(p.d)}-${twee(p.m)}-${p.j}` : leeg
}

/** 20 dec 2026 */
export function formatDatumKort(v: DatumInvoer, leeg = ''): string {
  const p = delen(v)
  return p ? `${p.d} ${MAANDEN_KORT[p.m - 1]} ${p.j}` : leeg
}

/** 20 december 2026 */
export function formatDatumLang(v: DatumInvoer, leeg = ''): string {
  const p = delen(v)
  return p ? `${p.d} ${MAANDEN[p.m - 1]} ${p.j}` : leeg
}

/** 20 dec */
export function formatDagMaand(v: DatumInvoer, leeg = ''): string {
  const p = delen(v)
  return p ? `${p.d} ${MAANDEN_KORT[p.m - 1]}` : leeg
}

/** 10:00 */
export function formatTijd(v: DatumInvoer, leeg = ''): string {
  const p = delen(v)
  return p ? `${twee(p.u)}:${twee(p.mi)}` : leeg
}

/** 20-12-2026 10:00 */
export function formatDatumTijd(v: DatumInvoer, leeg = ''): string {
  const p = delen(v)
  return p ? `${formatDatum(v)} ${twee(p.u)}:${twee(p.mi)}` : leeg
}

/** 20 dec 2026, 10:00 */
export function formatDatumTijdKort(v: DatumInvoer, leeg = ''): string {
  const p = delen(v)
  return p ? `${formatDatumKort(v)}, ${twee(p.u)}:${twee(p.mi)}` : leeg
}

/** 20 dec, 10:00 */
export function formatDagMaandTijd(v: DatumInvoer, leeg = ''): string {
  const p = delen(v)
  return p ? `${formatDagMaand(v)}, ${twee(p.u)}:${twee(p.mi)}` : leeg
}

/** za 20 dec · 10:00 */
export function formatWeekdagTijd(v: DatumInvoer, leeg = ''): string {
  const p = delen(v)
  return p ? `${DAGEN_KORT[p.wd]} ${p.d} ${MAANDEN_KORT[p.m - 1]} · ${twee(p.u)}:${twee(p.mi)}` : leeg
}

/** zaterdag 20 december */
export function formatWeekdagLang(v: DatumInvoer, leeg = ''): string {
  const p = delen(v)
  return p ? `${DAGEN[p.wd]} ${p.d} ${MAANDEN[p.m - 1]}` : leeg
}

/** Maandnaam (1–12), bijv. 'december' */
export function maandNaam(maand1: number): string {
  return MAANDEN[(maand1 - 1 + 12) % 12]
}

export function dagNaamKort(weekdagZo0: number): string {
  return DAGEN_KORT[weekdagZo0]
}

/** Huidig uur (0–23) in Nederland, bijv. voor een begroeting of een cron-controle. */
export function uurInNederland(nu: Date = new Date()): number {
  return delen(nu)!.u
}

/** Vervaldatum: kalenderdatum + aantal dagen, als 'JJJJ-MM-DD'. */
export function vervalSleutel(datum: DatumInvoer, termijnDagen: number): string {
  const s = datumSleutel(datum)
  return s ? plusDagen(s, termijnDagen) : ''
}
