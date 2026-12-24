import { sql } from '@/lib/db'
import { lokaalNaarDate } from '@/lib/tijd'

// Tot december 2026 stuurde de agenda de ingevoerde tijd ('2026-12-20T10:00') zonder tijdzone
// naar de database. Postgres (UTC) las dat als 10:00 UTC, wat in Nederland 11:00 is (zomer: 12:00).
// Nieuwe en bewerkte afspraken worden met tijd_nl = TRUE opgeslagen. Oude rijen houden FALSE
// totdat Ahmet de eenmalige correctie uitvoert (zie corrigeerOudeAgendaTijden).
let klaar = false
export async function ensureAgendaKolommen() {
  if (klaar) return
  await sql`ALTER TABLE agenda_items ADD COLUMN IF NOT EXISTS tijd_nl BOOLEAN NOT NULL DEFAULT FALSE`
  await sql`ALTER TABLE agenda_items ADD COLUMN IF NOT EXISTS bijgewerkt_op TIMESTAMPTZ`
  klaar = true
}

export const AGENDA_STATUSSEN = ['gepland', 'voltooid', 'geannuleerd'] as const

export type AgendaInvoer = {
  titel: string
  start: Date
  eind: Date | null
  notities: string | null
  klant_id: number | null
  klus_id: number | null
  status: string
}

/** Controleert en zet formulierinvoer (Nederlandse tijd) om. Geeft een foutmelding of de schone invoer. */
export function leesAgendaInvoer(body: any): { fout: string } | { invoer: AgendaInvoer } {
  const titel = String(body?.titel ?? '').trim()
  if (!titel) return { fout: 'Vul een titel in.' }
  if (titel.length > 255) return { fout: 'De titel is te lang (max. 255 tekens).' }

  const start = lokaalNaarDate(String(body?.datum_start ?? ''))
  if (!start) return { fout: 'Vul een geldige begintijd in.' }

  let eind: Date | null = null
  if (body?.datum_eind) {
    eind = lokaalNaarDate(String(body.datum_eind))
    if (!eind) return { fout: 'Vul een geldige eindtijd in.' }
    if (eind.getTime() <= start.getTime()) return { fout: 'De eindtijd moet na de begintijd liggen.' }
  }

  const status = String(body?.status ?? 'gepland')
  if (!(AGENDA_STATUSSEN as readonly string[]).includes(status)) return { fout: 'Onbekende status.' }

  const id = (v: unknown) => {
    const n = Number(v)
    return Number.isInteger(n) && n > 0 ? n : null
  }
  const notities = String(body?.notities ?? '').trim() || null
  if (notities && notities.length > 5000) return { fout: 'De notities zijn te lang (max. 5000 tekens).' }

  return { invoer: { titel, start, eind, notities, klant_id: id(body?.klant_id), klus_id: id(body?.klus_id), status } }
}

/** Oude afspraken die nog met de verkeerde tijd zijn opgeslagen (voor de correctieknop). */
export async function oudeAgendaItems() {
  await ensureAgendaKolommen()
  return await sql`
    SELECT id, titel, datum_start, datum_eind
    FROM agenda_items
    WHERE tijd_nl = FALSE
    ORDER BY datum_start
  `
}

/**
 * Eenmalige, idempotente correctie: de opgeslagen UTC-klok is eigenlijk Nederlandse tijd.
 * 10:00 UTC (getoond als 11:00) wordt 10:00 Nederlandse tijd. Daarna tijd_nl = TRUE,
 * dus een tweede keer draaien verandert niets.
 */
export async function corrigeerOudeAgendaTijden(ids: number[]): Promise<number> {
  await ensureAgendaKolommen()
  if (ids.length === 0) return 0
  const rows = await sql`
    UPDATE agenda_items
    SET datum_start = (datum_start AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Amsterdam',
        datum_eind  = CASE WHEN datum_eind IS NULL THEN NULL
                           ELSE (datum_eind AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Amsterdam' END,
        tijd_nl = TRUE,
        bijgewerkt_op = NOW()
    WHERE tijd_nl = FALSE AND id = ANY(${ids}::int[])
    RETURNING id
  `
  return rows.length
}

/** Oude afspraken die al goed staan (bijv. handmatig aangepast) zonder verschuiving als 'goed' markeren. */
export async function markeerAgendaTijdenGoed(ids: number[]): Promise<number> {
  await ensureAgendaKolommen()
  if (ids.length === 0) return 0
  const rows = await sql`
    UPDATE agenda_items SET tijd_nl = TRUE
    WHERE tijd_nl = FALSE AND id = ANY(${ids}::int[])
    RETURNING id
  `
  return rows.length
}
