import { sql } from '@/lib/db'
import { ensureFactuurKolommen } from '@/lib/facturen'
import { ensureProjectbeheerTables } from '@/lib/projectbeheer'
import { ensureDossierTabellen, OPLEVER_PUNTEN, RAPPORT_GETEKEND, projectSoort } from '@/lib/project-dossier'
import { leesInstelling, zetInstelling } from '@/lib/instellingen'
import { meld } from '@/lib/melding'

/* ============================================================
   Projectstatus loopt mee met wat er in het project gebeurt.

   De status van een project (klussen.status) volgt de 8 stappen:
     aanvraag → schouwing → offerte → akkoord + voorschot → inkoop
     → installatie → oplevering → nazorg
   via deze vijf statussen:
     nieuw            aanvraag binnen, nog niets gedaan
     in_behandeling   schouwing gedaan
     offerte_gestuurd offerte verstuurd
     gepland          offerte geaccepteerd of voorschot betaald
     afgerond         opleverlijst compleet of (eind)factuur betaald

   Regels:
   - Alleen vooruit, nooit terug. Handmatig bijstellen (statusknop op het
     project) blijft mogelijk; pas bij een volgende gebeurtenis wordt de
     status weer op het afgeleide niveau gezet (als dat hoger is).
   - Idempotent: nogmaals draaien verandert niets.
   - Een mislukte bijwerking mag de gebeurtenis zelf (versturen, betalen,
     tekenen) nooit laten mislukken: gebruik de *Veilig-varianten.
   ============================================================ */

export const STATUS_VOLGORDE = ['nieuw', 'in_behandeling', 'offerte_gestuurd', 'gepland', 'afgerond'] as const
export type ProjectStatus = (typeof STATUS_VOLGORDE)[number]

/** Rang van een status; onbekende statussen (-1) worden nooit automatisch aangepast. */
export function statusRang(status: string | null | undefined): number {
  return STATUS_VOLGORDE.indexOf(String(status ?? '') as ProjectStatus)
}

/** Welke stap (index in STAPPEN) een status minimaal betekent. */
export const STAP_VOOR_STATUS: Record<ProjectStatus, number> = {
  nieuw: 0,            // aanvraag
  in_behandeling: 1,   // schouwing
  offerte_gestuurd: 2, // offerte
  gepland: 3,          // akkoord + voorschot
  afgerond: 6,         // oplevering
}

type Feiten = {
  schouwing: boolean
  offerteVerstuurd: boolean
  offerteGeaccepteerd: boolean
  voorschotBetaald: boolean
  eindBetaald: boolean
  opleveringCompleet: boolean
}

/** Afgeleide status uit de feiten van een project. */
export function afgeleideStatus(f: Feiten): ProjectStatus {
  if (f.eindBetaald || f.opleveringCompleet) return 'afgerond'
  if (f.offerteGeaccepteerd || f.voorschotBetaald) return 'gepland'
  if (f.offerteVerstuurd) return 'offerte_gestuurd'
  if (f.schouwing) return 'in_behandeling'
  return 'nieuw'
}

/** Opleverlijst compleet: alle punten van dit soort project afgevinkt (rapport-punt via getekend rapport). */
export function opleverlijstCompleet(
  klus: { type_werk?: string | null; product?: string | null },
  oplevering: Record<string, { gedaan?: boolean }> | null | undefined,
  rapportGetekend: boolean,
): boolean {
  const punten = OPLEVER_PUNTEN[projectSoort(klus)]
  return punten.every(p => (p.sleutel === RAPPORT_GETEKEND ? rapportGetekend : !!oplevering?.[p.sleutel]?.gedaan))
}

export type StatusWijziging = { id: number; van: string; naar: ProjectStatus }

/**
 * Zet de status van één project (of alle projecten bij klusId = null) vooruit naar wat de
 * gegevens zeggen. Geeft de wijzigingen terug.
 */
export async function werkProjectstatusBij(klusId: number | null): Promise<StatusWijziging[]> {
  await Promise.all([ensureFactuurKolommen(), ensureProjectbeheerTables(), ensureDossierTabellen()])
  const alle = klusId === null
  const rows = await sql`
    SELECT k.id, k.status, k.type_werk, k.product,
           d.oplevering,
           (d.schouwing_op IS NOT NULL) AS schouwing,
           EXISTS (SELECT 1 FROM offertes o WHERE o.klus_id = k.id
                     AND (o.sent_at IS NOT NULL OR o.status IN ('gestuurd', 'geaccepteerd') OR o.accepted_at IS NOT NULL)) AS offerte_verstuurd,
           EXISTS (SELECT 1 FROM offertes o WHERE o.klus_id = k.id
                     AND (o.accepted_at IS NOT NULL OR o.status = 'geaccepteerd')) AS offerte_geaccepteerd,
           EXISTS (SELECT 1 FROM facturen f WHERE f.klus_id = k.id
                     AND f.soort = 'voorschot' AND f.status = 'betaald') AS voorschot_betaald,
           EXISTS (SELECT 1 FROM facturen f WHERE f.klus_id = k.id
                     AND f.soort IN ('normaal', 'eind') AND f.status = 'betaald') AS eind_betaald,
           EXISTS (SELECT 1 FROM opleveringsrapporten r WHERE r.klus_id = k.id
                     AND r.getekend_op IS NOT NULL) AS rapport_getekend
    FROM klussen k
    LEFT JOIN project_dossier d ON d.klus_id = k.id
    WHERE (${alle} OR k.id = ${klusId ?? 0})
  `
  const wijzigingen: StatusWijziging[] = []
  for (const r of rows as any[]) {
    const huidig = statusRang(r.status)
    if (huidig < 0) continue // onbekende status: niet aankomen
    const oplevering = r.oplevering && typeof r.oplevering === 'object' ? r.oplevering : {}
    const doel = afgeleideStatus({
      schouwing: !!r.schouwing,
      offerteVerstuurd: !!r.offerte_verstuurd,
      offerteGeaccepteerd: !!r.offerte_geaccepteerd,
      voorschotBetaald: !!r.voorschot_betaald,
      eindBetaald: !!r.eind_betaald,
      opleveringCompleet: opleverlijstCompleet(r, oplevering, !!r.rapport_getekend),
    })
    if (statusRang(doel) <= huidig) continue
    // Alleen bijwerken als de status intussen niet door iets anders is veranderd
    const upd = await sql`
      UPDATE klussen SET status = ${doel}, bijgewerkt_op = NOW()
      WHERE id = ${r.id} AND status = ${r.status}
      RETURNING id
    `
    if (upd[0]) {
      wijzigingen.push({ id: r.id, van: r.status, naar: doel })
      if (doel === 'afgerond') await meldEindfactuurKlaar(r.id)
    }
  }
  return wijzigingen
}

/**
 * 50/50 (keuze b): bij oplevering staat de eindfactuur nog als concept klaar. Niet automatisch
 * versturen, alleen een melding "Eindfactuur klaar om te versturen" (één keer per eindfactuur).
 * Faalt nooit naar buiten.
 */
export async function meldEindfactuurKlaar(klusId: number): Promise<void> {
  try {
    const eind = (await sql`
      SELECT f.id FROM facturen f JOIN klanten k ON k.id = f.klant_id
      WHERE f.klus_id = ${klusId} AND f.soort = 'eind' AND f.status = 'concept' AND NOT COALESCE(f.is_demo, FALSE)
        AND NOT COALESCE(k.is_demo, FALSE)
      ORDER BY f.id DESC LIMIT 1
    `)[0]
    if (!eind) return
    const link = `/facturen/${eind.id}`
    const al = await sql`SELECT 1 FROM admin_notifications WHERE type = 'eindfactuur_klaar' AND link = ${link} LIMIT 1`
    if (al[0]) return
    await meld({
      type: 'eindfactuur_klaar',
      titel: 'Eindfactuur klaar om te versturen',
      bericht: 'Het project is opgeleverd. Controleer de eindfactuur en klik op "Eindfactuur versturen".',
      link,
      push: false,
    })
  } catch (err) {
    console.error('[projectstatus] melding eindfactuur', klusId, err)
  }
}

/** Zoals werkProjectstatusBij voor één project, maar gooit nooit (logt alleen). */
export async function werkProjectstatusBijVeilig(klusId: number | null | undefined): Promise<void> {
  if (!klusId || !Number.isFinite(Number(klusId))) return
  try {
    await werkProjectstatusBij(Number(klusId))
  } catch (err) {
    console.error('[projectstatus] bijwerken mislukt voor project', klusId, err)
  }
}

/** Projectstatus bijwerken na een gebeurtenis op een factuur (betaald, status gewijzigd). */
export async function werkProjectstatusBijVoorFactuur(factuurId: number | null | undefined): Promise<void> {
  if (!factuurId) return
  try {
    const r = await sql`SELECT klus_id FROM facturen WHERE id = ${factuurId}`
    await werkProjectstatusBijVeilig(r[0]?.klus_id)
  } catch (err) {
    console.error('[projectstatus] project van factuur niet gevonden', factuurId, err)
  }
}

/** Projectstatus bijwerken na een gebeurtenis op een offerte (verstuurd, geaccepteerd). */
export async function werkProjectstatusBijVoorOfferte(offerteId: number | null | undefined): Promise<void> {
  if (!offerteId) return
  try {
    const r = await sql`SELECT klus_id FROM offertes WHERE id = ${offerteId}`
    await werkProjectstatusBijVeilig(r[0]?.klus_id)
  } catch (err) {
    console.error('[projectstatus] project van offerte niet gevonden', offerteId, err)
  }
}

/* ── Eenmalige herberekening voor bestaande projecten ─────────────────── */

export const HERBEREKEND_SLEUTEL = 'projectstatus_herberekend_v1'
let _herberekend = false

/**
 * Eenmalig (per database) alle bestaande projecten vooruitzetten naar hun afgeleide status.
 * Draait bij het eerste laden van Vandaag of de projectenlijst na de update. Het resultaat
 * (tijdstip + welke projecten van → naar) staat in crm_instellingen onder HERBEREKEND_SLEUTEL.
 * Idempotent: ook als twee verzoeken tegelijk draaien gaat er niets mis (alleen vooruit,
 * met controle op de oude status).
 */
export async function herberekenProjectstatussenEenmalig(): Promise<void> {
  if (_herberekend) return
  try {
    const gedaan = await leesInstelling(HERBEREKEND_SLEUTEL)
    if (gedaan) { _herberekend = true; return }
    const wijzigingen = await werkProjectstatusBij(null)
    await zetInstelling(HERBEREKEND_SLEUTEL, { op: new Date().toISOString(), aantal: wijzigingen.length, wijzigingen })
    if (wijzigingen.length) console.log('[projectstatus] eenmalige herberekening:', JSON.stringify(wijzigingen))
    _herberekend = true
  } catch (err) {
    console.error('[projectstatus] eenmalige herberekening mislukt', err)
  }
}
