import { sql, berekenTotalen } from '@/lib/db'
import { ensureFactuurKolommen, logFactuur, offerteNummer } from '@/lib/facturen'
import { ensureVerzendlog } from '@/lib/verzendlog'
import { parseRegels } from '@/lib/omzet'
import type { OpvolgItem, OpvolgSoort } from '@/lib/opvolgen-teksten'

/* ============================================================
   Opvolgen (kaart op Vandaag): wie moet Ahmet even een berichtje sturen?

   - offerte:  verstuurd, niet geaccepteerd/geweigerd/verlopen, ≥ 7 dagen geleden
   - verloopt: verstuurde offerte die binnen 3 dagen verloopt (geldig tot)
   - factuur:  te laat (status te_laat, of verstuurd en over de vervaldatum)

   "Later" verbergt een item 3 dagen (tabel vandaag_uitgesteld).
   Een opvolging via WhatsApp of mail wordt gelogd: facturen in factuur_log
   (herinnering_whatsapp / herinnering_mail), offertes in de verzendlog
   (kanaal herinnering_whatsapp / herinnering_mail). Er wordt nooit iets
   automatisch verstuurd: WhatsApp en mail opent Ahmet zelf.
   ============================================================ */

export const OFFERTE_OPVOLGEN_NA_DAGEN = 7
export const OFFERTE_VERLOOPT_BINNEN_DAGEN = 3
export const UITSTEL_DAGEN = 3
export const MAX_OPVOLGEN = 12
/** Binnen dit aantal minuten geen tweede identieke log (dubbelklik, opnieuw openen) */
const LOG_VENSTER_MINUTEN = 10

const site = () => (process.env.SITE_URL ?? 'https://portaal.ozvoltelektro.nl').replace(/\/$/, '')

let _uitstelOk: Promise<void> | null = null
/** Lazy DDL: tabel voor "Later" */
export function ensureUitgesteld(): Promise<void> {
  if (!_uitstelOk) {
    _uitstelOk = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS vandaag_uitgesteld (
          soort  VARCHAR(20) NOT NULL,
          ref_id INTEGER NOT NULL,
          tot    TIMESTAMPTZ NOT NULL,
          PRIMARY KEY (soort, ref_id)
        )
      `
    })().catch(err => { _uitstelOk = null; throw err })
  }
  return _uitstelOk
}

export const OPVOLG_SOORTEN: OpvolgSoort[] = ['factuur', 'verloopt', 'offerte']

/** Item 3 dagen verbergen. Idempotent (nogmaals = opnieuw 3 dagen vanaf nu). */
export async function stelUit(soort: OpvolgSoort, refId: number, dagen = UITSTEL_DAGEN): Promise<string> {
  await ensureUitgesteld()
  const r = await sql`
    INSERT INTO vandaag_uitgesteld (soort, ref_id, tot)
    VALUES (${soort}, ${refId}, NOW() + make_interval(days => ${dagen}::int))
    ON CONFLICT (soort, ref_id) DO UPDATE SET tot = EXCLUDED.tot
    RETURNING tot
  `
  return new Date(r[0].tot).toISOString()
}

export type OpvolgKanaal = 'whatsapp' | 'mail'

/**
 * Legt een opvolging vast bij de offerte of factuur. Idempotent: dezelfde opvolging binnen
 * LOG_VENSTER_MINUTEN wordt niet nogmaals gelogd. Geeft terug of er gelogd is.
 */
export async function logOpvolging(doc: 'offerte' | 'factuur', refId: number, kanaal: OpvolgKanaal): Promise<boolean> {
  const actie = `herinnering_${kanaal}`
  if (doc === 'factuur') {
    const recent = await sql`
      SELECT 1 FROM factuur_log WHERE factuur_id = ${refId} AND actie = ${actie}
        AND tijdstip > NOW() - make_interval(mins => ${LOG_VENSTER_MINUTEN}::int) LIMIT 1
    `.catch(() => [])
    if (recent[0]) return false
    await logFactuur(refId, actie, { reden: kanaal === 'whatsapp' ? 'Herinnering via WhatsApp geopend vanaf Vandaag' : 'Herinnering per mail geopend vanaf Vandaag' })
    return true
  }
  await ensureVerzendlog()
  const recent = await sql`
    SELECT 1 FROM verzendlog WHERE soort = 'offerte' AND ref_id = ${refId} AND kanaal = ${actie}
      AND op > NOW() - make_interval(mins => ${LOG_VENSTER_MINUTEN}::int) LIMIT 1
  `
  if (recent[0]) return false
  await sql`INSERT INTO verzendlog (soort, ref_id, kanaal, ok) VALUES ('offerte', ${refId}, ${actie}, true)`
  return true
}

function projectLabel(r: any): string | null {
  return r.type_werk ? String(r.type_werk) : null
}

/** Eén bron mag mislukken zonder dat Vandaag stukgaat. */
async function veilig<T>(naam: string, q: Promise<T[]>): Promise<T[]> {
  try { return await q } catch (err) { console.error(`[opvolgen] ${naam}`, err); return [] }
}

/**
 * Alle opvolg-items (zonder de uitgestelde), belangrijkste eerst.
 * Vier queries parallel; laatste herinneringen in één query per log (geen N+1).
 */
export async function opvolgItems(): Promise<{ items: OpvolgItem[]; totaal: number }> {
  await Promise.all([
    ensureUitgesteld().catch(err => console.error('[opvolgen] tabel', err)),
    ensureFactuurKolommen().catch(err => console.error('[opvolgen] kolommen', err)),
    ensureVerzendlog().catch(err => console.error('[opvolgen] verzendlog', err)),
  ])
  const [offertes, facturen, uitgesteld] = await Promise.all([
    veilig<any>('offertes', sql`
      SELECT o.id, o.offertenummer, o.regels, o.korting_pct, o.btw_pct, o.accept_token,
             to_char(o.geldig_tot, 'YYYY-MM-DD') AS geldig_tot,
             to_jsonb(o) ->> 'geopend_op' AS geopend_op,
             o.klus_id, k.type_werk, kt.naam AS klant_naam, kt.locatie, kt.telefoon, kt.email,
             ((NOW() AT TIME ZONE 'Europe/Amsterdam')::date - (COALESCE(o.sent_at, o.datum::timestamptz) AT TIME ZONE 'Europe/Amsterdam')::date)::int AS dagen_sinds,
             (o.geldig_tot - (NOW() AT TIME ZONE 'Europe/Amsterdam')::date)::int AS dagen_over
      FROM offertes o
      JOIN klanten kt ON kt.id = o.klant_id
      LEFT JOIN klussen k ON k.id = o.klus_id
      WHERE NOT COALESCE(o.is_demo, FALSE) AND NOT COALESCE(kt.is_demo, FALSE)
        AND o.status = 'gestuurd' AND o.accepted_at IS NULL
        AND (o.geldig_tot IS NULL OR o.geldig_tot >= (NOW() AT TIME ZONE 'Europe/Amsterdam')::date)
        AND (
          (COALESCE(o.sent_at, o.datum::timestamptz) AT TIME ZONE 'Europe/Amsterdam')::date
            <= (NOW() AT TIME ZONE 'Europe/Amsterdam')::date - ${OFFERTE_OPVOLGEN_NA_DAGEN}::int
          OR o.geldig_tot <= (NOW() AT TIME ZONE 'Europe/Amsterdam')::date + ${OFFERTE_VERLOOPT_BINNEN_DAGEN}::int
        )
      ORDER BY o.geldig_tot ASC NULLS LAST, o.id ASC
      LIMIT 50
    `),
    veilig<any>('facturen', sql`
      SELECT f.id, f.factuurnummer, f.regels, f.btw_pct, to_jsonb(f) ->> 'betaal_token' AS betaal_token, f.klus_id,
             to_char(f.factuurdatum + COALESCE(f.betalingstermijn, 14), 'YYYY-MM-DD') AS vervaldatum,
             k.type_werk, kt.naam AS klant_naam, kt.locatie, kt.telefoon, kt.email,
             ((NOW() AT TIME ZONE 'Europe/Amsterdam')::date - (f.factuurdatum + COALESCE(f.betalingstermijn, 14)))::int AS dagen_te_laat
      FROM facturen f
      JOIN klanten kt ON kt.id = f.klant_id
      LEFT JOIN klussen k ON k.id = f.klus_id
      WHERE NOT f.is_demo AND NOT COALESCE(kt.is_demo, FALSE)
        AND (f.status = 'te_laat'
             OR (f.status = 'verstuurd' AND f.factuurdatum + COALESCE(f.betalingstermijn, 14) < (NOW() AT TIME ZONE 'Europe/Amsterdam')::date))
      ORDER BY f.factuurdatum ASC, f.id ASC
      LIMIT 50
    `),
    veilig<any>('uitgesteld', sql`SELECT soort, ref_id FROM vandaag_uitgesteld WHERE tot > NOW()`),
  ])

  const offerteIds = offertes.map(o => Number(o.id))
  const factuurIds = facturen.map(f => Number(f.id))
  const [offerteLog, factuurLog] = await Promise.all([
    offerteIds.length ? veilig<any>('offerte-log', sql`
      SELECT ref_id, MAX(op) AS op FROM verzendlog
      WHERE soort = 'offerte' AND kanaal LIKE 'herinnering_%' AND ref_id = ANY(${offerteIds}::int[])
      GROUP BY ref_id
    `) : Promise.resolve([] as any[]),
    factuurIds.length ? veilig<any>('factuur-log', sql`
      SELECT factuur_id AS ref_id, MAX(tijdstip) AS op FROM factuur_log
      WHERE actie LIKE 'herinnering_%' AND factuur_id = ANY(${factuurIds}::int[])
      GROUP BY factuur_id
    `) : Promise.resolve([] as any[]),
  ])
  const laatst = (rows: any[]) => new Map(rows.map(r => [Number(r.ref_id), r.op ? new Date(r.op).toISOString() : null]))
  const offerteLaatst = laatst(offerteLog)
  const factuurLaatst = laatst(factuurLog)
  const verborgen = new Set(uitgesteld.map((u: any) => `${u.soort}-${u.ref_id}`))

  const items: OpvolgItem[] = []
  for (const f of facturen) {
    const id = Number(f.id)
    items.push({
      sleutel: `factuur-${id}`, soort: 'factuur', refId: id, doc: 'factuur',
      nummer: f.factuurnummer ?? '', klantNaam: f.klant_naam ?? '', plaats: f.locatie ?? null, telefoon: f.telefoon ?? null, email: f.email ?? null,
      project: projectLabel(f), klusId: f.klus_id ?? null,
      bedrag: berekenTotalen(parseRegels(f.regels), 0, Number(f.btw_pct ?? 21)).inclBtw,
      dagen: Math.max(0, Number(f.dagen_te_laat) || 0),
      link: f.betaal_token ? `${site()}/betalen/${f.betaal_token}` : null,
      datum: f.vervaldatum ?? null, geopendOp: null, laatstHerinnerd: factuurLaatst.get(id) ?? null,
      href: `/facturen/${id}`,
    })
  }
  for (const o of offertes) {
    const id = Number(o.id)
    const over = o.geldig_tot ? Number(o.dagen_over) : null
    const verloopt = over !== null && over <= OFFERTE_VERLOOPT_BINNEN_DAGEN
    items.push({
      sleutel: `${verloopt ? 'verloopt' : 'offerte'}-${id}`, soort: verloopt ? 'verloopt' : 'offerte', refId: id, doc: 'offerte',
      nummer: offerteNummer(o.offertenummer), klantNaam: o.klant_naam ?? '', plaats: o.locatie ?? null, telefoon: o.telefoon ?? null, email: o.email ?? null,
      project: projectLabel(o), klusId: o.klus_id ?? null,
      bedrag: berekenTotalen(parseRegels(o.regels), Number(o.korting_pct ?? 0), Number(o.btw_pct ?? 21)).inclBtw,
      dagen: verloopt ? Math.max(0, over!) : Math.max(0, Number(o.dagen_sinds) || 0),
      link: o.accept_token ? `${site()}/offerte/${o.accept_token}` : null,
      datum: o.geldig_tot ?? null,
      geopendOp: o.geopend_op ? new Date(o.geopend_op).toISOString() : null,
      laatstHerinnerd: offerteLaatst.get(id) ?? null,
      href: `/offertes/${id}`,
    })
  }

  const zichtbaar = items.filter(i => !verborgen.has(`${i.soort}-${i.refId}`))
  const volgorde: Record<OpvolgSoort, number> = { factuur: 0, verloopt: 1, offerte: 2 }
  zichtbaar.sort((a, b) => volgorde[a.soort] - volgorde[b.soort]
    || (a.soort === 'verloopt' ? a.dagen - b.dagen : b.dagen - a.dagen))
  return { items: zichtbaar.slice(0, MAX_OPVOLGEN), totaal: zichtbaar.length }
}
