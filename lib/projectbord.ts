import { sql, berekenTotalen } from '@/lib/db'
import { ensureFactuurKolommen } from '@/lib/facturen'
import { ensureProjectbeheerTables } from '@/lib/projectbeheer'
import { ensureDossierTabellen, STAPPEN, type StapSleutel } from '@/lib/project-dossier'
import { opleverlijstCompleet } from '@/lib/projectstatus'
import { parseRegels } from '@/lib/omzet'
import { klussenVoorOfferteUitSchouwing } from '@/lib/schouwing-offerte-server'
import {
  bordStap, dagenSinds, laatste, LOOPT_VAST_DAGEN, NAZORG_ZICHTBAAR_DAGEN, type StapKlaar,
} from '@/lib/projectbord-stappen'

/* ============================================================
   Projectbord (/projecten/bord en de strook op Vandaag).
   Eén query voor alle projecten + één voor de inkooplijsten (geen N+1).
   De stappen worden afgeleid zoals op de projectpagina (lib/projectbord-stappen.ts).
   Afgeronde projecten staan er niet op, behalve nazorg in de laatste 30 dagen.
   ============================================================ */

/**
 * Actie op een kaart. 'status' en 'stap' zetten het project handmatig door via de bestaande routes
 * (PATCH /api/klussen/[id] met een status, of PATCH /api/klussen/[id]/dossier met een handmatige stap).
 * Er worden nooit facturen gemaakt of berichten verstuurd; al het andere is een link.
 */
export type BordActie =
  | { soort: 'status'; label: string; status: 'in_behandeling'; uitleg: string }
  | { soort: 'stap'; label: string; stap: 'installatie'; uitleg: string }
  | { soort: 'link'; label: string; href: string; primair?: boolean }

export type BordKaart = {
  id: number
  stap: number
  stapSleutel: StapSleutel
  klantNaam: string
  plaats: string | null
  werk: string | null
  /** incl. btw, van de geaccepteerde of anders de laatste offerte */
  bedrag: number | null
  dagen: number | null
  looptVast: boolean
  /** Eerstvolgende geplande afspraak (ISO), of null */
  afspraak: string | null
  acties: BordActie[]
}

export type Projectbord = {
  kaarten: BordKaart[]
  perStap: { sleutel: StapSleutel; label: string; aantal: number; vast: number }[]
}

const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, any> : {})
const iso = (v: unknown) => (v ? (v instanceof Date ? v.toISOString() : String(v)) : null)

/** Wat kan Ahmet vanaf het bord doen? Eén actie per kaart, passend bij de fase (ontwerp Projectbord). */
function actiesVoor(stap: StapSleutel, r: any): BordActie[] {
  const project = `/klussen/${r.id}`
  switch (stap) {
    case 'aanvraag': return [r.uit_schouwing
      ? { soort: 'link', label: 'Offerte maken uit schouwing', href: `${project}#schouwing` }
      : { soort: 'link', label: 'Schouwing plannen', href: project }]
    case 'schouwing': return [
      r.uit_schouwing
        ? { soort: 'link', label: 'Offerte maken uit schouwing', href: `${project}#schouwing` }
        : { soort: 'link', label: 'Offerte maken', href: r.concept_offerte_id ? `/offertes/${r.concept_offerte_id}` : `/offertes/nieuw?klus=${r.id}` },
      // Volgende stap: schouwing gedaan → status 'in_behandeling'
      { soort: 'status', label: 'Volgende stap', status: 'in_behandeling', uitleg: 'Schouwing gedaan: zet het project op In behandeling' },
    ]
    case 'offerte': return [r.concept_offerte_id
      ? { soort: 'link', label: 'Offerte versturen', href: `/offertes/${r.concept_offerte_id}` }
      : r.uit_schouwing
        ? { soort: 'link', label: 'Offerte maken uit schouwing', href: `${project}#schouwing` }
        : { soort: 'link', label: 'Offerte maken', href: `/offertes/nieuw?klus=${r.id}` }]
    case 'akkoord':
      // Getekend maar voorschot nog open → naar de voorschotfactuur (betaallink sturen doe je daar zelf)
      if (r.getekend && r.voorschot_id) return [{ soort: 'link', label: 'Betaallink sturen', href: `/facturen/${r.voorschot_id}` }]
      return [{ soort: 'link', label: 'Opvolgen', href: r.leidend_id ? `/offertes/${r.leidend_id}` : project }]
    case 'inkoop': return [{ soort: 'link', label: 'Inkoop openen', href: '/inkoop' }]
    case 'installatie': return [{ soort: 'stap', label: 'Naar oplevering →', stap: 'installatie', uitleg: 'Installatie afvinken: het project gaat naar Oplevering' }]
    case 'oplevering': return [r.eind_concept_id
      ? { soort: 'link', label: 'Eindfactuur versturen', href: `/facturen/${r.eind_concept_id}`, primair: true }
      : { soort: 'link', label: 'Opleverlijst', href: project }]
    default: return []
  }
}

export async function projectbordData(nu: Date = new Date()): Promise<Projectbord> {
  await Promise.all([ensureFactuurKolommen(), ensureProjectbeheerTables(), ensureDossierTabellen()])
  const [rows, inkoopRows] = await Promise.all([
    sql`
      SELECT k.id, k.status, k.type_werk, k.product, k.gebeld_status, k.gebeld_op, k.aangemaakt_op, k.bijgewerkt_op,
             kt.naam AS klant_naam, kt.locatie,
             to_char(d.schouwing_op, 'YYYY-MM-DD') AS schouwing_op, d.stappen, d.oplevering,
             os.verstuurd AS offerte_verstuurd, os.laatst_verstuurd,
             og.accepted_at AS getekend_op, og.getekend, og.betaling_50_50,
             vs.id AS voorschot_id, vs.status AS voorschot_status, vs.betaald_op AS voorschot_betaald_op, vs.tikkie_betaald_op AS voorschot_tikkie_op,
             rap.getekend_op AS rapport_getekend_op,
             eb.betaald_op AS eind_betaald_op,
             ec.id AS eind_concept_id,
             lo.id AS leidend_id, lo.regels AS leidend_regels, lo.korting_pct AS leidend_korting, lo.btw_pct AS leidend_btw,
             co.id AS concept_offerte_id,
             ag.datum_start AS volgende_afspraak
      FROM klussen k
      JOIN klanten kt ON kt.id = k.klant_id
      LEFT JOIN project_dossier d ON d.klus_id = k.id
      LEFT JOIN LATERAL (
        SELECT BOOL_OR(o.sent_at IS NOT NULL OR o.status IN ('gestuurd', 'geaccepteerd')) AS verstuurd, MAX(o.sent_at) AS laatst_verstuurd
        FROM offertes o WHERE o.klus_id = k.id
      ) os ON TRUE
      LEFT JOIN LATERAL (
        SELECT TRUE AS getekend, o.accepted_at, COALESCE((to_jsonb(o) ->> 'betaling_50_50')::boolean, FALSE) AS betaling_50_50
        FROM offertes o WHERE o.klus_id = k.id AND (o.accepted_at IS NOT NULL OR o.status = 'geaccepteerd')
        ORDER BY o.datum DESC, o.id DESC LIMIT 1
      ) og ON TRUE
      LEFT JOIN LATERAL (
        SELECT f.id, f.status, f.betaald_op, to_jsonb(f) ->> 'tikkie_betaald_op' AS tikkie_betaald_op
        FROM facturen f WHERE f.klus_id = k.id AND f.soort = 'voorschot'
        ORDER BY f.factuurdatum ASC, f.id ASC LIMIT 1
      ) vs ON TRUE
      LEFT JOIN LATERAL (
        SELECT MAX(r.getekend_op) AS getekend_op FROM opleveringsrapporten r WHERE r.klus_id = k.id
      ) rap ON TRUE
      LEFT JOIN LATERAL (
        SELECT MAX(COALESCE(f.betaald_op, f.bijgewerkt_op)) AS betaald_op FROM facturen f
        WHERE f.klus_id = k.id AND f.soort IN ('normaal', 'eind') AND f.status = 'betaald'
      ) eb ON TRUE
      LEFT JOIN LATERAL (
        SELECT f.id FROM facturen f WHERE f.klus_id = k.id AND f.soort = 'eind' AND f.status = 'concept'
        ORDER BY f.id DESC LIMIT 1
      ) ec ON TRUE
      LEFT JOIN LATERAL (
        SELECT o.id, o.regels, o.korting_pct, o.btw_pct FROM offertes o WHERE o.klus_id = k.id
        ORDER BY (o.accepted_at IS NOT NULL OR o.status = 'geaccepteerd') DESC,
                 (o.status IN ('concept', 'gestuurd')) DESC, (o.status <> 'vervangen') DESC, o.datum DESC, o.id DESC
        LIMIT 1
      ) lo ON TRUE
      LEFT JOIN LATERAL (
        SELECT o.id FROM offertes o WHERE o.klus_id = k.id AND o.status = 'concept' ORDER BY o.id DESC LIMIT 1
      ) co ON TRUE
      LEFT JOIN LATERAL (
        SELECT MIN(a.datum_start) AS datum_start FROM agenda_items a
        WHERE a.klus_id = k.id AND a.status = 'gepland' AND a.datum_start >= DATE_TRUNC('day', NOW())
      ) ag ON TRUE
      WHERE NOT COALESCE(kt.is_demo, FALSE)
        AND k.status IN ('nieuw', 'in_behandeling', 'offerte_gestuurd', 'gepland', 'afgerond')
        AND NOT (k.status = 'afgerond' AND COALESCE(d.stappen ? 'nazorg', FALSE))
      ORDER BY k.aangemaakt_op ASC, k.id ASC
    `,
    sql`
      SELECT l.klus_id, COUNT(i.id)::int AS totaal, COUNT(i.id) FILTER (WHERE i.afgevinkt)::int AS klaar
      FROM inkoop_lijsten l LEFT JOIN inkoop_items i ON i.lijst_id = l.id
      WHERE l.klus_id IS NOT NULL GROUP BY l.klus_id
    `.catch(err => { console.error('[projectbord] inkoop', err); return [] as any[] }),
  ])

  // Ingevulde schouwing (vaste velden) en nog geen offerte: "Offerte maken uit schouwing" (lib/schouwing-offerte-server.ts)
  const uitSchouwing = await klussenVoorOfferteUitSchouwing((rows as any[]).map(r => Number(r.id)))
    .catch(err => { console.error('[projectbord] schouwing', err); return new Set<number>() })
  const inkoop = new Map((inkoopRows as any[]).map(r => [Number(r.klus_id), { totaal: Number(r.totaal), klaar: Number(r.klaar) }]))
  const kaarten: BordKaart[] = []

  for (const r of rows as any[]) {
    const stappen = obj(r.stappen)
    const oplevering = obj(r.oplevering)
    const ink = inkoop.get(Number(r.id))
    const voorschotBetaald = r.voorschot_status === 'betaald' || !!r.voorschot_tikkie_op
    const klaar: StapKlaar = {
      aanvraag: true,
      schouwing: !!r.schouwing_op,
      offerte: !!r.offerte_verstuurd,
      akkoord: !!r.getekend && (!r.betaling_50_50 || voorschotBetaald),
      inkoop: !!stappen.inkoop || (!!ink && ink.totaal > 0 && ink.klaar === ink.totaal),
      installatie: !!stappen.installatie,
      oplevering: opleverlijstCompleet(r, oplevering, !!r.rapport_getekend_op),
      nazorg: !!stappen.nazorg,
    }
    const opgeleverdOp = laatste(
      ...Object.values(oplevering).map((p: any) => (p && typeof p === 'object' ? p.op ?? null : null)),
      iso(r.rapport_getekend_op), iso(r.eind_betaald_op),
    )
    const sinds: Record<StapSleutel, string | null> = {
      aanvraag: iso(r.aangemaakt_op),
      schouwing: iso(r.gebeld_op),
      offerte: r.schouwing_op ?? null,
      akkoord: iso(r.laatst_verstuurd),
      inkoop: laatste(iso(r.getekend_op), r.betaling_50_50 ? iso(r.voorschot_betaald_op) ?? r.voorschot_tikkie_op : null),
      installatie: stappen.inkoop ? String(stappen.inkoop) : null,
      oplevering: stappen.installatie ? String(stappen.installatie) : null,
      // Nazorg: vanaf oplevering/eindbetaling; anders de laatste wijziging van het (afgeronde) project
      nazorg: opgeleverdOp ?? iso(r.bijgewerkt_op),
    }
    const stap = bordStap({ status: r.status, gebeldStatus: r.gebeld_status ?? null, klaar, sinds })
    if (stap === null) continue
    const sleutel = STAPPEN[stap].sleutel
    const dagen = dagenSinds(sinds[sleutel], nu)
    // Afgerond: alleen nazorg van de laatste 30 dagen
    if (r.status === 'afgerond' && (sleutel !== 'nazorg' || dagen === null || dagen > NAZORG_ZICHTBAAR_DAGEN)) continue
    const bedrag = r.leidend_id
      ? berekenTotalen(parseRegels(r.leidend_regels), Number(r.leidend_korting ?? 0), Number(r.leidend_btw ?? 21)).inclBtw
      : null
    kaarten.push({
      id: Number(r.id), stap, stapSleutel: sleutel,
      klantNaam: r.klant_naam ?? 'Onbekende klant', plaats: r.locatie ?? null, werk: r.type_werk ?? null,
      bedrag, dagen,
      // Nazorg is wachten op de klant; daar geen "loopt vast"
      looptVast: sleutel !== 'nazorg' && dagen !== null && dagen > LOOPT_VAST_DAGEN,
      afspraak: iso(r.volgende_afspraak),
      // Voorschot nog open: de voorschotfactuur bestaat en is niet betaald
      acties: actiesVoor(sleutel, { ...r, voorschot_id: r.voorschot_id && !voorschotBetaald ? r.voorschot_id : null, uit_schouwing: uitSchouwing.has(Number(r.id)) }),
    })
  }

  // Binnen een stap: langst wachtend eerst
  kaarten.sort((a, b) => a.stap - b.stap || (b.dagen ?? -1) - (a.dagen ?? -1))
  const perStap = STAPPEN.map((s, i) => {
    const inStap = kaarten.filter(k => k.stap === i)
    return { sleutel: s.sleutel, label: s.label, aantal: inStap.length, vast: inStap.filter(k => k.looptVast).length }
  })
  return { kaarten, perStap }
}
