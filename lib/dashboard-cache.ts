import { unstable_cache } from 'next/cache'
import { sql } from '@/lib/db'
import { ensureFactuurKolommen } from '@/lib/facturen'

export const DASHBOARD_TAG = 'dashboard'

export const getDashboardData = unstable_cache(
  async () => {
    // is_demo-kolommen moeten bestaan: demo-gegevens (Rabo-beoordeling) tellen niet mee
    await ensureFactuurKolommen().catch(err => console.error('[dashboard] kolommen', err))
    const [stats, geldStats, nieuweKlussen, agendaVandaag, openFacturen, recenteOffertes, teLaatFacturen] = await Promise.all([
      sql`
        SELECT
          (SELECT COUNT(*)::int FROM klussen WHERE status='nieuw' AND klant_id NOT IN (SELECT id FROM klanten WHERE is_demo)) AS nieuw,
          (SELECT COUNT(*)::int FROM klussen WHERE status IN ('in_behandeling','offerte_gestuurd','gepland') AND klant_id NOT IN (SELECT id FROM klanten WHERE is_demo)) AS open,
          (SELECT COUNT(*)::int FROM klanten WHERE NOT is_demo) AS klanten,
          (SELECT COUNT(*)::int FROM offertes WHERE NOT is_demo AND status IN ('concept','gestuurd')) AS offertes_open,
          (SELECT COUNT(*)::int FROM facturen WHERE NOT is_demo AND status IN ('verstuurd','te_laat')) AS facturen_open,
          (SELECT COUNT(*)::int FROM facturen WHERE NOT is_demo AND status='te_laat') AS te_laat
      `,
      sql`
        SELECT
          COALESCE((
            SELECT SUM(
              GREATEST((SELECT COALESCE(SUM((r->>'aantal')::numeric * (r->>'prijs')::numeric), 0)
               FROM jsonb_array_elements(regels) r)
              - COALESCE(korting_pct, 0), 0)
              * (1 + btw_pct / 100.0)
            )
            FROM offertes WHERE NOT is_demo AND status IN ('concept','gestuurd')
          ), 0) AS offertes_waarde,

          COALESCE((
            SELECT SUM(
              (SELECT COALESCE(SUM((r->>'aantal')::numeric * (r->>'prijs')::numeric), 0)
               FROM jsonb_array_elements(regels) r)
              * (1 + btw_pct / 100.0)
            )
            FROM facturen WHERE NOT is_demo AND status IN ('verstuurd','te_laat')
          ), 0) AS facturen_open_waarde,

          COALESCE((
            SELECT SUM(
              (SELECT COALESCE(SUM((r->>'aantal')::numeric * (r->>'prijs')::numeric), 0)
               FROM jsonb_array_elements(regels) r)
              * (1 + btw_pct / 100.0)
            )
            FROM facturen WHERE NOT is_demo AND status = 'te_laat'
          ), 0) AS te_laat_waarde,

          COALESCE((
            SELECT SUM(
              (SELECT COALESCE(SUM((r->>'aantal')::numeric * (r->>'prijs')::numeric), 0)
               FROM jsonb_array_elements(regels) r)
              * (1 + btw_pct / 100.0)
            )
            FROM facturen
            WHERE NOT is_demo AND (status = 'betaald' OR (soort = 'credit' AND status = 'terug_te_betalen'))
              AND DATE_TRUNC('month', factuurdatum) = DATE_TRUNC('month', CURRENT_DATE)
          ), 0) AS omzet_maand,

          COALESCE((
            SELECT SUM(
              (SELECT COALESCE(SUM((r->>'aantal')::numeric * (r->>'prijs')::numeric), 0)
               FROM jsonb_array_elements(regels) r)
              * (1 + btw_pct / 100.0)
            )
            FROM facturen
            WHERE NOT is_demo AND (status = 'betaald' OR (soort = 'credit' AND status = 'terug_te_betalen'))
              AND DATE_TRUNC('month', factuurdatum) = DATE_TRUNC('month', CURRENT_DATE - INTERVAL '1 month')
          ), 0) AS omzet_vorige_maand
      `,
      sql`
        SELECT k.id, k.type_werk, k.status, k.bron, k.aangemaakt_op,
               kt.naam AS klant_naam, kt.telefoon, kt.locatie
        FROM klussen k
        JOIN klanten kt ON kt.id = k.klant_id
        WHERE k.status = 'nieuw'
        ORDER BY k.aangemaakt_op DESC
        LIMIT 6
      `,
      sql`
        SELECT a.*, kt.naam AS klant_naam
        FROM agenda_items a
        LEFT JOIN klanten kt ON kt.id = a.klant_id
        WHERE DATE(a.datum_start AT TIME ZONE 'Europe/Amsterdam') = CURRENT_DATE
          AND a.status = 'gepland'
        ORDER BY a.datum_start ASC
        LIMIT 5
      `,
      sql`
        SELECT f.id, f.factuurnummer, f.status, f.factuurdatum, f.regels, f.btw_pct, kt.naam AS klant_naam
        FROM facturen f
        JOIN klanten kt ON kt.id = f.klant_id
        WHERE NOT f.is_demo AND f.status IN ('verstuurd','te_laat')
        ORDER BY f.status DESC, f.factuurdatum ASC
        LIMIT 5
      `,
      sql`
        SELECT o.id, o.offertenummer, o.status, o.datum, o.regels, o.korting_pct, o.btw_pct, kt.naam AS klant_naam
        FROM offertes o
        JOIN klanten kt ON kt.id = o.klant_id
        WHERE NOT o.is_demo AND o.status IN ('concept','gestuurd')
        ORDER BY o.datum DESC
        LIMIT 4
      `,
      sql`
        SELECT f.id, f.factuurnummer, kt.naam AS klant_naam, f.factuurdatum
        FROM facturen f
        JOIN klanten kt ON kt.id = f.klant_id
        WHERE NOT f.is_demo AND f.status = 'te_laat'
        ORDER BY f.factuurdatum ASC
        LIMIT 3
      `,
    ])
    return { stats, geldStats, nieuweKlussen, agendaVandaag, openFacturen, recenteOffertes, teLaatFacturen }
  },
  ['dashboard-data-v2'],
  { revalidate: 60, tags: [DASHBOARD_TAG] }
)

/* ────────────────────────────────────────────────────────────
   Vandaag (startscherm) — géén bedragen, alleen wat er te doen is.
   Alles afgeleid uit bestaande statussen; demo-gegevens tellen niet mee.
   ──────────────────────────────────────────────────────────── */

export type TeDoenSoort = 'te_laat' | 'aanvraag' | 'factuur' | 'inkoop' | 'verloopt' | 'offerte'

export type TeDoenItem = {
  sleutel: string
  soort: TeDoenSoort
  label: string      // chip: "Te laat", "Factuur", ...
  titel: string      // "Groepenkast — J. Bakker, Culemborg"
  uitleg: string     // "Opgeleverd, eindfactuur maken"
  knop: string       // "Openen", "Herinneren", ...
  href: string
}

/** Hoe lang een conceptofferte mag blijven liggen voordat hij op "Te doen" komt. */
export const CONCEPT_OFFERTE_DAGEN = 3
/** Waarschuwen als een verstuurde offerte binnen zoveel dagen verloopt. */
export const OFFERTE_VERLOOPT_DAGEN = 7
export const MAX_TE_DOEN = 10

// Volgorde = belangrijkheid
const PRIORITEIT: TeDoenSoort[] = ['te_laat', 'aanvraag', 'factuur', 'inkoop', 'verloopt', 'offerte']

function projectNaam(r: { type_werk?: string | null; klant_naam?: string | null; locatie?: string | null }) {
  const wie = [r.klant_naam, r.locatie].filter(Boolean).join(', ')
  return r.type_werk ? `${r.type_werk} — ${wie}` : wie || 'Onbekende klant'
}

const BRON_LABEL: Record<string, string> = { contact: 'website', website: 'website', whatsapp: 'WhatsApp', mail: 'mail', email: 'mail', telefoon: 'telefoon' }
function bronLabel(bron?: string | null) {
  const b = String(bron ?? '').toLowerCase()
  return BRON_LABEL[b] ?? bron ?? ''
}

function dagen(n: number) {
  return n === 1 ? '1 dag' : `${n} dagen`
}

/** Eén bron mag mislukken (bijv. ontbrekende tabel) zonder dat het hele startscherm stukgaat. */
async function veilig<T>(naam: string, q: Promise<T[]>): Promise<T[]> {
  try { return await q } catch (err) { console.error(`[vandaag] ${naam}`, err); return [] }
}

export const getVandaagData = unstable_cache(
  async () => {
    await ensureFactuurKolommen().catch(err => console.error('[vandaag] kolommen', err))

    const [tellers, agenda, aanvragen, teLaat, factuurMaken, inkoop, verloopt, offerteVersturen] = await Promise.all([
      veilig<any>('tellers', sql`
        SELECT
          (SELECT COUNT(*)::int FROM klussen WHERE status='nieuw' AND klant_id NOT IN (SELECT id FROM klanten WHERE is_demo)) AS nieuw,
          (SELECT COUNT(*)::int FROM klussen WHERE status IN ('in_behandeling','offerte_gestuurd','gepland') AND klant_id NOT IN (SELECT id FROM klanten WHERE is_demo)) AS lopend,
          (SELECT COUNT(*)::int FROM agenda_items
             WHERE status = 'gepland'
               AND (datum_start AT TIME ZONE 'Europe/Amsterdam')::date = (NOW() AT TIME ZONE 'Europe/Amsterdam')::date) AS afspraken
      `),
      veilig<any>('agenda', sql`
        SELECT a.id, a.titel, a.datum_start, a.datum_eind, a.klus_id, kt.naam AS klant_naam, kt.locatie
        FROM agenda_items a
        LEFT JOIN klanten kt ON kt.id = a.klant_id
        WHERE a.status = 'gepland'
          AND (a.datum_start AT TIME ZONE 'Europe/Amsterdam')::date = (NOW() AT TIME ZONE 'Europe/Amsterdam')::date
        ORDER BY a.datum_start ASC
        LIMIT 8
      `),
      veilig<any>('aanvragen', sql`
        SELECT k.id, k.type_werk, k.bron, k.gebeld_status, k.aangemaakt_op, kt.naam AS klant_naam, kt.locatie
        FROM klussen k
        JOIN klanten kt ON kt.id = k.klant_id
        WHERE k.status = 'nieuw' AND NOT kt.is_demo
        ORDER BY k.aangemaakt_op DESC
        LIMIT 6
      `),
      // Factuur te laat: status te_laat, of verstuurd en over de betalingstermijn
      veilig<any>('te laat', sql`
        SELECT f.id, f.factuurnummer, kt.naam AS klant_naam, kt.locatie, k.type_werk,
               ((NOW() AT TIME ZONE 'Europe/Amsterdam')::date - (f.factuurdatum + COALESCE(f.betalingstermijn, 14)))::int AS dagen_te_laat
        FROM facturen f
        JOIN klanten kt ON kt.id = f.klant_id
        LEFT JOIN klussen k ON k.id = f.klus_id
        WHERE NOT f.is_demo
          AND (f.status = 'te_laat'
               OR (f.status = 'verstuurd' AND f.factuurdatum + COALESCE(f.betalingstermijn, 14) < (NOW() AT TIME ZONE 'Europe/Amsterdam')::date))
        ORDER BY f.factuurdatum ASC
        LIMIT 5
      `),
      // Factuur maken: project afgerond (of opleveringsrapport getekend) en nog geen verstuurde eind-/normale factuur
      veilig<any>('factuur maken', sql`
        SELECT k.id, k.type_werk, k.status, kt.naam AS klant_naam, kt.locatie,
               (SELECT f.id FROM facturen f
                 WHERE f.klus_id = k.id AND f.soort IN ('normaal','eind') AND f.status = 'concept'
                 ORDER BY f.id DESC LIMIT 1) AS concept_factuur_id
        FROM klussen k
        JOIN klanten kt ON kt.id = k.klant_id
        WHERE NOT kt.is_demo
          AND k.status = 'afgerond'
          AND NOT EXISTS (
            SELECT 1 FROM facturen f
            WHERE f.klus_id = k.id AND f.soort IN ('normaal','eind') AND f.status IN ('verstuurd','te_laat','betaald')
              AND NOT EXISTS (SELECT 1 FROM facturen c WHERE c.gecrediteerd_factuur_id = f.id AND c.soort = 'credit')
          )
        ORDER BY k.bijgewerkt_op DESC NULLS LAST
        LIMIT 5
      `),
      // Voorschot betaald → materiaal bestellen (nog geen inkooplijst voor dit project)
      veilig<any>('inkoop', sql`
        SELECT DISTINCT ON (k.id) k.id, k.type_werk, kt.naam AS klant_naam, kt.locatie, f.bijgewerkt_op
        FROM facturen f
        JOIN klussen k ON k.id = f.klus_id
        JOIN klanten kt ON kt.id = k.klant_id
        WHERE NOT f.is_demo
          AND f.soort = 'voorschot' AND f.status = 'betaald'
          AND k.status <> 'afgerond'
          AND NOT EXISTS (SELECT 1 FROM inkoop_lijsten il WHERE il.klus_id = k.id)
        ORDER BY k.id, f.bijgewerkt_op DESC
        LIMIT 5
      `),
      // Verstuurde offerte verloopt binnenkort
      veilig<any>('offerte verloopt', sql`
        SELECT o.id, o.offertenummer, o.geldig_tot, k.type_werk, kt.naam AS klant_naam, kt.locatie,
               (o.geldig_tot - (NOW() AT TIME ZONE 'Europe/Amsterdam')::date)::int AS dagen_over
        FROM offertes o
        JOIN klanten kt ON kt.id = o.klant_id
        LEFT JOIN klussen k ON k.id = o.klus_id
        WHERE NOT o.is_demo
          AND o.status = 'gestuurd' AND o.accepted_at IS NULL
          AND o.geldig_tot IS NOT NULL
          AND o.geldig_tot >= (NOW() AT TIME ZONE 'Europe/Amsterdam')::date
          AND o.geldig_tot <= (NOW() AT TIME ZONE 'Europe/Amsterdam')::date + ${OFFERTE_VERLOOPT_DAGEN}::int
        ORDER BY o.geldig_tot ASC
        LIMIT 5
      `),
      // Offerte nog versturen: concept dat al een paar dagen ligt, of project in behandeling
      // waarbij het bezoek (agenda-afspraak) al geweest is maar nog geen offerte bestaat
      veilig<any>('offerte versturen', sql`
        (
          SELECT 'concept' AS bron, o.id AS offerte_id, o.klus_id, k.type_werk, kt.naam AS klant_naam, kt.locatie,
                 ((NOW() AT TIME ZONE 'Europe/Amsterdam')::date - o.datum)::int AS dagen
          FROM offertes o
          JOIN klanten kt ON kt.id = o.klant_id
          LEFT JOIN klussen k ON k.id = o.klus_id
          WHERE NOT o.is_demo AND o.status = 'concept'
            AND o.datum <= (NOW() AT TIME ZONE 'Europe/Amsterdam')::date - ${CONCEPT_OFFERTE_DAGEN}::int
          ORDER BY o.datum ASC
          LIMIT 5
        )
        UNION ALL
        (
          SELECT 'bezoek' AS bron, NULL::int AS offerte_id, k.id AS klus_id, k.type_werk, kt.naam AS klant_naam, kt.locatie,
                 ((NOW() AT TIME ZONE 'Europe/Amsterdam')::date - MAX(a.datum_start AT TIME ZONE 'Europe/Amsterdam')::date)::int AS dagen
          FROM klussen k
          JOIN klanten kt ON kt.id = k.klant_id
          JOIN agenda_items a ON a.klus_id = k.id AND a.datum_start < NOW() AND a.status <> 'geannuleerd'
          WHERE NOT kt.is_demo
            AND k.status = 'in_behandeling'
            AND NOT EXISTS (SELECT 1 FROM offertes o WHERE o.klus_id = k.id)
          GROUP BY k.id, k.type_werk, kt.naam, kt.locatie
          ORDER BY MAX(a.datum_start) ASC
          LIMIT 5
        )
      `),
    ])

    const t = tellers[0] ?? { nieuw: 0, lopend: 0, afspraken: 0 }
    const items: TeDoenItem[] = []

    for (const f of teLaat) {
      const d = Math.max(0, Number(f.dagen_te_laat) || 0)
      items.push({
        sleutel: `tl-${f.id}`, soort: 'te_laat', label: 'Te laat',
        titel: projectNaam(f),
        uitleg: d > 0 ? `Factuur ${f.factuurnummer} ${dagen(d)} over de vervaldatum` : `Factuur ${f.factuurnummer} is verlopen`,
        knop: 'Herinneren', href: `/facturen/${f.id}`,
      })
    }
    for (const k of aanvragen) {
      if (k.gebeld_status && k.gebeld_status !== 'niet_gebeld') continue
      items.push({
        sleutel: `nw-${k.id}`, soort: 'aanvraag', label: 'Aanvraag',
        titel: projectNaam(k),
        uitleg: `Nieuwe aanvraag${k.bron ? ` via ${bronLabel(k.bron)}` : ''}, nog niet opgepakt`,
        knop: 'Oppakken', href: `/klussen/${k.id}`,
      })
    }
    for (const k of factuurMaken) {
      items.push({
        sleutel: `fm-${k.id}`, soort: 'factuur', label: 'Factuur',
        titel: projectNaam(k),
        uitleg: k.concept_factuur_id ? 'Afgerond, eindfactuur staat klaar als concept' : 'Afgerond, eindfactuur maken',
        knop: k.concept_factuur_id ? 'Versturen' : 'Factuur maken',
        href: k.concept_factuur_id ? `/facturen/${k.concept_factuur_id}` : `/klussen/${k.id}`,
      })
    }
    for (const k of inkoop) {
      items.push({
        sleutel: `ik-${k.id}`, soort: 'inkoop', label: 'Inkoop',
        titel: projectNaam(k),
        uitleg: 'Voorschot betaald, materiaal bestellen',
        knop: 'Bestellen', href: '/inkoop',
      })
    }
    for (const o of verloopt) {
      const d = Number(o.dagen_over) || 0
      items.push({
        sleutel: `vl-${o.id}`, soort: 'verloopt', label: 'Offerte',
        titel: projectNaam(o),
        uitleg: d <= 0 ? 'Offerte verloopt vandaag, even nabellen' : `Offerte verloopt over ${dagen(d)}, even nabellen`,
        knop: 'Openen', href: `/offertes/${o.id}`,
      })
    }
    for (const o of offerteVersturen) {
      const concept = o.bron === 'concept'
      items.push({
        sleutel: concept ? `ov-${o.offerte_id}` : `ob-${o.klus_id}`, soort: 'offerte', label: 'Offerte',
        titel: projectNaam(o),
        uitleg: concept
          ? `Conceptofferte ligt al ${dagen(Number(o.dagen) || 0)}, nog versturen`
          : 'Bezoek geweest, offerte nog maken en versturen',
        knop: 'Openen', href: concept ? `/offertes/${o.offerte_id}` : `/klussen/${o.klus_id}`,
      })
    }

    items.sort((a, b) => PRIORITEIT.indexOf(a.soort) - PRIORITEIT.indexOf(b.soort))
    const teDoen = items.slice(0, MAX_TE_DOEN)

    return {
      tellers: {
        afspraken: Number(t.afspraken) || 0,
        teDoen: items.length,
        lopend: Number(t.lopend) || 0,
        nieuw: Number(t.nieuw) || 0,
      },
      teDoen,
      agenda,
      aanvragen,
    }
  },
  ['vandaag-data-v1'],
  { revalidate: 60, tags: [DASHBOARD_TAG] }
)
