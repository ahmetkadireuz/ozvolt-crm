import { sql } from '@/lib/db'
import { ensureFactuurKolommen } from '@/lib/facturen'
import { factuurCijfers } from '@/lib/factuur-cijfers'
import { herberekenProjectstatussenEenmalig } from '@/lib/projectstatus'

/* Tellingen en lijsten voor Vandaag en Cijfers. Geen cache meer (zie getVandaagData). */

/**
 * Geldcijfers voor Boekhouding & cijfers (/cijfers). Bewust zonder cache: na een betaling of
 * een nieuwe factuur moet de pagina meteen kloppen (eerder gaf een 60-seconden-cache per
 * serverinstantie wisselende/oude cijfers). Factuurcijfers komen uit lib/factuur-cijfers.ts,
 * dezelfde definitie als de facturenlijst en Boekhouding.
 */
export async function getDashboardData() {
  // is_demo-kolommen moeten bestaan: demo-gegevens (Rabo-beoordeling) tellen niet mee
  await ensureFactuurKolommen().catch(err => console.error('[dashboard] kolommen', err))
  const [facturen, offerteStats, openFacturen, recenteOffertes] = await Promise.all([
    factuurCijfers(),
    sql`
      SELECT
        (SELECT COUNT(*)::int FROM offertes WHERE NOT is_demo AND status IN ('concept','gestuurd')) AS offertes_open,
        COALESCE((
          SELECT SUM(
            GREATEST((SELECT COALESCE(SUM((r->>'aantal')::numeric * (r->>'prijs')::numeric), 0)
             FROM jsonb_array_elements(regels) r)
            - COALESCE(korting_pct, 0), 0)
            * (1 + btw_pct / 100.0)
          )
          FROM offertes WHERE NOT is_demo AND status IN ('concept','gestuurd')
        ), 0) AS offertes_waarde
    `,
    sql`
      SELECT f.id, f.factuurnummer, f.status, f.factuurdatum, f.regels, f.btw_pct, kt.naam AS klant_naam,
             (f.factuurdatum + COALESCE(f.betalingstermijn, 14)) < (NOW() AT TIME ZONE 'Europe/Amsterdam')::date AS verlopen
      FROM facturen f
      JOIN klanten kt ON kt.id = f.klant_id
      WHERE NOT f.is_demo AND f.status IN ('verstuurd','te_laat')
      ORDER BY f.status DESC, f.factuurdatum ASC, f.id ASC
      LIMIT 5
    `,
    sql`
      SELECT o.id, o.offertenummer, o.status, o.datum, o.regels, o.korting_pct, o.btw_pct, kt.naam AS klant_naam
      FROM offertes o
      JOIN klanten kt ON kt.id = o.klant_id
      WHERE NOT o.is_demo AND o.status IN ('concept','gestuurd')
      ORDER BY o.datum DESC, o.id DESC
      LIMIT 4
    `,
  ])
  const o = offerteStats[0] ?? {}
  return {
    facturen,
    offertesOpen: Number(o.offertes_open) || 0,
    offertesWaarde: Number(o.offertes_waarde) || 0,
    openFacturen,
    recenteOffertes,
  }
}

/**
 * Aantal nieuwe aanvragen (project met status 'nieuw', geen demo-klant). Eén bron van waarheid
 * voor de menu-badge (app/layout.tsx) en de tegel/lijst op Vandaag.
 */
export async function telNieuweAanvragen(): Promise<number> {
  const r = await sql`
    SELECT COUNT(*)::int AS n FROM klussen k JOIN klanten kt ON kt.id = k.klant_id
    WHERE k.status = 'nieuw' AND NOT COALESCE(kt.is_demo, FALSE)
  `
  return Number(r[0]?.n) || 0
}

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
/** Zoveel nieuwe aanvragen staan er in de lijst op Vandaag (de tegel telt ze allemaal). */
export const MAX_AANVRAGEN = 10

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

/**
 * Alles voor het startscherm. Bewust zonder cache: met unstable_cache (60 s, per serverinstantie,
 * nooit geïnvalideerd) gaf verversen afwisselend oude en nieuwe tellingen (6 ↔ 7 taken).
 * De queries zijn klein; live is hier de enige manier om stabiel én actueel te zijn.
 */
export async function getVandaagData() {
    await ensureFactuurKolommen().catch(err => console.error('[vandaag] kolommen', err))
    // Eenmalig: bestaande projecten vooruitzetten naar hun afgeleide status (lib/projectstatus.ts)
    await herberekenProjectstatussenEenmalig()

    const [nieuw, tellers, agenda, aanvragen, teLaat, factuurMaken, inkoop, verloopt, offerteVersturen] = await Promise.all([
      // Zelfde telling als de menu-badge (app/layout.tsx)
      telNieuweAanvragen().catch(err => { console.error('[vandaag] nieuw', err); return 0 }),
      veilig<any>('tellers', sql`
        SELECT
          (SELECT COUNT(*)::int FROM klussen k JOIN klanten kt ON kt.id = k.klant_id
             WHERE k.status IN ('in_behandeling','offerte_gestuurd','gepland') AND NOT COALESCE(kt.is_demo, FALSE)) AS lopend,
          (SELECT COUNT(*)::int FROM agenda_items a LEFT JOIN klanten kt ON kt.id = a.klant_id
             WHERE a.status = 'gepland' AND NOT COALESCE(kt.is_demo, FALSE)
               AND (a.datum_start AT TIME ZONE 'Europe/Amsterdam')::date = (NOW() AT TIME ZONE 'Europe/Amsterdam')::date) AS afspraken
      `),
      veilig<any>('agenda', sql`
        SELECT a.id, a.titel, a.datum_start, a.datum_eind, a.klus_id, kt.naam AS klant_naam, kt.locatie
        FROM agenda_items a
        LEFT JOIN klanten kt ON kt.id = a.klant_id
        WHERE a.status = 'gepland' AND NOT COALESCE(kt.is_demo, FALSE)
          AND (a.datum_start AT TIME ZONE 'Europe/Amsterdam')::date = (NOW() AT TIME ZONE 'Europe/Amsterdam')::date
        ORDER BY a.datum_start ASC, a.id ASC
        LIMIT 8
      `),
      veilig<any>('aanvragen', sql`
        SELECT k.id, k.type_werk, k.bron, k.gebeld_status, k.aangemaakt_op, kt.naam AS klant_naam, kt.locatie
        FROM klussen k
        JOIN klanten kt ON kt.id = k.klant_id
        WHERE k.status = 'nieuw' AND NOT COALESCE(kt.is_demo, FALSE)
        ORDER BY k.aangemaakt_op DESC, k.id DESC
        LIMIT ${MAX_AANVRAGEN}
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
        ORDER BY f.factuurdatum ASC, f.id ASC
        LIMIT 5
      `),
      // Factuur maken: project afgerond (of opleveringsrapport getekend) en nog geen verstuurde eind-/normale factuur
      veilig<any>('factuur maken', sql`
        SELECT k.id, k.type_werk, k.status, kt.naam AS klant_naam, kt.locatie,
               (SELECT f.id FROM facturen f
                 WHERE f.klus_id = k.id AND f.soort IN ('normaal','eind') AND f.status = 'concept'
                 ORDER BY f.id DESC LIMIT 1) AS concept_factuur_id,
               (SELECT f.soort FROM facturen f
                 WHERE f.klus_id = k.id AND f.soort IN ('normaal','eind') AND f.status = 'concept'
                 ORDER BY f.id DESC LIMIT 1) AS concept_factuur_soort
        FROM klussen k
        JOIN klanten kt ON kt.id = k.klant_id
        WHERE NOT kt.is_demo
          AND k.status = 'afgerond'
          AND NOT EXISTS (
            SELECT 1 FROM facturen f
            WHERE f.klus_id = k.id AND f.soort IN ('normaal','eind') AND f.status IN ('verstuurd','te_laat','betaald')
              AND NOT EXISTS (SELECT 1 FROM facturen c WHERE c.gecrediteerd_factuur_id = f.id AND c.soort = 'credit')
          )
        ORDER BY k.bijgewerkt_op DESC NULLS LAST, k.id DESC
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
        ORDER BY o.geldig_tot ASC, o.id ASC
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
          ORDER BY o.datum ASC, o.id ASC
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
          ORDER BY MAX(a.datum_start) ASC, k.id ASC
          LIMIT 5
        )
      `),
    ])

    const t = tellers[0] ?? { lopend: 0, afspraken: 0 }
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
        // 50/50: de eindfactuur staat al als concept klaar en gaat pas nu (bij oplevering) de deur uit
        uitleg: k.concept_factuur_soort === 'eind' ? 'Eindfactuur klaar om te versturen'
          : k.concept_factuur_id ? 'Afgerond, eindfactuur staat klaar als concept' : 'Afgerond, eindfactuur maken',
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
        nieuw,
      },
      teDoen,
      agenda,
      aanvragen,
    }
}
