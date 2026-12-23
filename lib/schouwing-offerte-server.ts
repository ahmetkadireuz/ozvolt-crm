import { sql } from '@/lib/db'
import { haalDossier, projectSoort, ensureDossierTabellen, type ProjectSoort } from '@/lib/project-dossier'
import { allePakketten, ensurePakketIdsKolom, leesPakketIds, leesUoItemsPakket, leesWaItems } from '@/lib/pakketten'
import { alleProducten, isEigenaar, productVoorRol, type Rol } from '@/lib/producten'
import { AFGESLOTEN_OFFERTE_STATUSSEN, ensureOfferteKolommen, maakOfferteVoorProject, offerteNr } from '@/lib/offertes'
import { ensureUoKolom } from '@/lib/offerte-sjablonen'
import { parseUoItems } from '@/lib/uitgangspunten'
import {
  PRODUCT_CATEGORIEEN_ZOEK, heeftVasteSchouwing, leesVast, maakVoorstel, voorstelInvoegen,
  type Voorstel, type VoorstelProduct,
} from '@/lib/schouwing-offerte'

/* ============================================================
   Schouwing → offerte: gegevens ophalen en de offerte maken of vullen.
   De regels zelf staan in lib/schouwing-offerte.ts (puur, getest).
   Een verstuurde offerte wordt nooit aangepast: toevoegen kan alleen
   aan een concept. Alles uit het dossier blijft intern.
   ============================================================ */

export type OfferteStand = {
  /** De lopende offerte als die nog concept is: daaraan kan toegevoegd worden */
  concept: { id: number; nummer: string } | null
  /** De lopende offerte als die al verstuurd is (alleen een nieuwe offerte kan; die vervangt hem) */
  verstuurd: { id: number; nummer: string; status: string } | null
  /** Getekende offerte van het project */
  getekend: { id: number; nummer: string } | null
}

export type SchouwingVoorstel = {
  soort: ProjectSoort
  voorstel: Voorstel
  stand: OfferteStand
}

async function offerteStand(klusId: number): Promise<OfferteStand> {
  const rows = await sql`
    SELECT id, offertenummer, status, accepted_at FROM offertes
    WHERE klus_id = ${klusId} AND status <> 'vervangen'
    ORDER BY datum DESC, id DESC
  `
  const lopend = (rows as any[]).find(o => !o.accepted_at && !AFGESLOTEN_OFFERTE_STATUSSEN.includes(o.status))
  const getekend = (rows as any[]).find(o => o.accepted_at || o.status === 'geaccepteerd')
  return {
    concept: lopend && lopend.status === 'concept' ? { id: lopend.id, nummer: offerteNr(lopend.offertenummer) } : null,
    verstuurd: lopend && lopend.status !== 'concept' ? { id: lopend.id, nummer: offerteNr(lopend.offertenummer), status: lopend.status } : null,
    getekend: getekend ? { id: getekend.id, nummer: offerteNr(getekend.offertenummer) } : null,
  }
}

/** Voorstel met alle interne gegevens (inkoop); voor weergave aan een niet-eigenaar zie voorstelVoorRol. */
async function berekenVoorstel(klusId: number): Promise<{ soort: ProjectSoort; voorstel: Voorstel } | null> {
  const klus = (await sql`SELECT id, type_werk, product FROM klussen WHERE id = ${klusId}`)[0]
  if (!klus) return null
  const soort = projectSoort(klus)
  const [dossier, pakketten, producten] = await Promise.all([
    haalDossier(klusId),
    allePakketten('eigenaar'),
    alleProducten({ alleenActief: true }),
  ])
  const lijst: VoorstelProduct[] = producten
    .filter(p => PRODUCT_CATEGORIEEN_ZOEK.includes(p.categorie))
    .map(p => productVoorRol(p, 'eigenaar') as unknown as VoorstelProduct)
  const voorstel = maakVoorstel({ soort, vast: leesVast(dossier.schouwing), vrij: dossier.schouwing, pakketten, producten: lijst })
  return { soort, voorstel }
}

/** Inkoop alleen voor de eigenaar. */
function voorstelVoorRol(v: Voorstel, rol: Rol): Voorstel {
  if (isEigenaar(rol)) return v
  const zonder = (r: Voorstel['pakketRegels'][number]) => ({ ...r, inkoop_ex: null })
  return { ...v, pakketRegels: v.pakketRegels.map(zonder), extraRegels: v.extraRegels.map(zonder) }
}

export async function schouwingVoorstel(klusId: number, rol: Rol): Promise<SchouwingVoorstel | null> {
  const [b, stand] = await Promise.all([berekenVoorstel(klusId), offerteStand(klusId)])
  if (!b) return null
  return { soort: b.soort, voorstel: voorstelVoorRol(b.voorstel, rol), stand }
}

export type MaakOpties = {
  /** 'toevoegen' aan het lopende concept, of een 'nieuw'e offerte */
  modus: 'toevoegen' | 'nieuw'
  /** Sleutels van uitgevinkte regels, opties, uitgangspunten en werkafspraken */
  uit: string[]
  /** Bij 'toevoegen': het concept dat in het venster stond */
  offerteId?: number | null
  /** Bij 'nieuw' met een lopende offerte: die offerte (bevestigd in het venster), wordt 'vervangen' */
  vervang?: number | null
  /** Bij 'nieuw' terwijl er al een getekende offerte is: bewust toch een aparte offerte */
  tochApart?: boolean
}

export class SchouwingFout extends Error {
  constructor(message: string, public status = 409) { super(message) }
}

/**
 * Maakt een nieuwe concept-offerte uit de schouwing of vult het lopende concept aan.
 * Het voorstel wordt hier opnieuw berekend met de actuele prijzen (niet wat de browser stuurt).
 */
export async function offerteUitSchouwing(klusId: number, opts: MaakOpties): Promise<{ offerteId: number; samenvatting: string }> {
  await Promise.all([ensureOfferteKolommen(), ensureUoKolom(), ensurePakketIdsKolom()])
  const b = await berekenVoorstel(klusId)
  if (!b) throw new SchouwingFout('Project niet gevonden', 404)
  const { voorstel } = b
  const stand = await offerteStand(klusId)
  const lopend = stand.concept ?? stand.verstuurd

  let offerteId: number
  if (opts.modus === 'toevoegen') {
    if (!stand.concept || stand.concept.id !== Number(opts.offerteId)) {
      throw new SchouwingFout('Het concept is intussen veranderd (verstuurd, vervangen of verwijderd). Open het venster opnieuw.')
    }
    offerteId = stand.concept.id
  } else {
    if (lopend && lopend.id !== Number(opts.vervang)) {
      throw new SchouwingFout(`Er is een lopende offerte (${lopend.nummer}). Open het venster opnieuw en kies wat je wilt.`)
    }
    if (!lopend && stand.getekend && !opts.tochApart) {
      throw new SchouwingFout(`Dit project heeft al een getekende offerte (${stand.getekend.nummer}).`)
    }
    const oud = lopend ? (await sql`SELECT betaling_50_50 FROM offertes WHERE id = ${lopend.id}`)[0] : null
    offerteId = await maakOfferteVoorProject(klusId, { betaling5050: !!oud?.betaling_50_50 })
    if (lopend) {
      // Eén actieve offerte per project: de lopende vervalt (zoals bij "Nieuwe offerteversie"); de inhoud blijft ongewijzigd
      const weg = await sql`
        UPDATE offertes SET status = 'vervangen', vervangen_door_id = ${offerteId}, bijgewerkt_op = NOW()
        WHERE id = ${lopend.id} AND accepted_at IS NULL AND status <> ALL(${AFGESLOTEN_OFFERTE_STATUSSEN}::text[])
        RETURNING id
      `
      if (!weg[0]) {
        await sql`DELETE FROM offertes WHERE id = ${offerteId} AND status = 'concept'`
        throw new SchouwingFout(`${lopend.nummer} is intussen getekend of vervallen. Er is niets gewijzigd.`)
      }
    }
  }

  const rij = (await sql`SELECT regels, uo_items, wa_items, pakket_ids FROM offertes WHERE id = ${offerteId}`)[0]
  const regels = Array.isArray(rij?.regels) ? rij.regels : []
  const res = voorstelInvoegen({
    voorstel, uit: opts.uit, regels,
    uoItems: parseUoItems(rij?.uo_items), waItems: leesWaItems(rij?.wa_items),
  })
  const pakketIds = leesPakketIds(rij?.pakket_ids)
  if (res.pakketGebruikt && voorstel.pakket) pakketIds.push(voorstel.pakket.id)

  // Alleen een concept (nooit een verstuurde of getekende offerte)
  const bijgewerkt = await sql`
    UPDATE offertes SET regels = ${JSON.stringify(res.regels)}::jsonb,
      uo_items = ${JSON.stringify(leesUoItemsPakket(res.uoItems))}::jsonb,
      wa_items = ${JSON.stringify(res.waItems)}::jsonb,
      pakket_ids = ${pakketIds.length ? JSON.stringify(pakketIds) : null}::jsonb,
      bijgewerkt_op = NOW()
    WHERE id = ${offerteId} AND status = 'concept' AND accepted_at IS NULL
    RETURNING id
  `
  if (!bijgewerkt[0]) throw new SchouwingFout('Deze offerte is geen concept meer en wordt niet aangepast.')

  const n = (aantal: number, een: string, meer: string) => `${aantal} ${aantal === 1 ? een : meer}`
  const delen = [
    n(res.nieuweRegels.length, 'regel', 'regels'),
    res.nieuweUo.length ? n(res.nieuweUo.length, 'tekst', 'teksten') : null,
    res.nieuweWa.length ? n(res.nieuweWa.length, 'werkafspraak', 'werkafspraken') : null,
  ].filter(Boolean)
  const samenvatting = `Uit de schouwing: ${delen.join(', ')} toegevoegd${res.overgeslagen ? ` (${res.overgeslagen} stond${res.overgeslagen === 1 ? '' : 'en'} er al)` : ''}. Controleer de offerte voor je verstuurt.`
  return { offerteId, samenvatting }
}

/* ---------- Voor het projectbord en Vandaag/Te doen ---------- */

/**
 * Projecten met ingevulde vaste schouwingsvelden en (nog) zonder offerte: actie "Offerte maken uit schouwing".
 * Eén query voor een hele lijst; zonder `klusIds` alle projecten die niet afgerond zijn.
 */
export async function klussenVoorOfferteUitSchouwing(klusIds?: number[]): Promise<Set<number>> {
  await ensureDossierTabellen()
  const ids = klusIds ?? null
  const rows = await sql`
    SELECT d.klus_id, d.schouwing FROM project_dossier d
    JOIN klussen k ON k.id = d.klus_id
    WHERE d.schouwing ? 'vast'
      AND (${ids}::int[] IS NULL OR d.klus_id = ANY(${ids}::int[]))
      AND (${ids}::int[] IS NOT NULL OR k.status <> 'afgerond')
      AND NOT EXISTS (SELECT 1 FROM offertes o WHERE o.klus_id = d.klus_id AND o.status <> 'vervangen')
  `
  return new Set((rows as any[]).filter(r => heeftVasteSchouwing(r.schouwing)).map(r => Number(r.klus_id)))
}

/** Heeft dit project een ingevulde schouwing (vaste velden) en nog geen offerte? */
export async function kanOfferteUitSchouwing(klusId: number): Promise<boolean> {
  return (await klussenVoorOfferteUitSchouwing([klusId])).has(klusId)
}
