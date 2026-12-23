import { sql } from '@/lib/db'
import { leesVast } from '@/lib/schouwing-offerte'

/* ============================================================
   Projectdossier: schouwing, foto's, aantekeningen, handmatige
   stappen en oplevering-checklist per project. Alles is intern
   (alleen voor Ozvolt) en komt nooit in het klantportaal.
   Tabellen worden lazy aangemaakt, net als elders in dit CRM.
   ============================================================ */

export type ProjectSoort = 'thuisbatterij' | 'laadpaal' | 'standaard'

export type SchouwingVeld = { sleutel: string; label: string; placeholder?: string }
export type OpleverPunt = { sleutel: string; label: string; invoer?: string }

/** Soort project, afgeleid uit type werk en product. */
export function projectSoort(klus: { type_werk?: string | null; product?: string | null }): ProjectSoort {
  const t = `${klus.type_werk ?? ''} ${klus.product ?? ''}`.toLowerCase()
  if (t.includes('batterij')) return 'thuisbatterij'
  if (t.includes('laadpa') || t.includes('laadstation')) return 'laadpaal'
  return 'standaard'
}

export const SOORT_LABEL: Record<ProjectSoort, string> = {
  thuisbatterij: 'Thuisbatterij',
  laadpaal: 'Laadpaal',
  standaard: 'Project',
}

const AANSLUITING: SchouwingVeld = { sleutel: 'aansluiting', label: 'Aansluiting', placeholder: 'bv. 3-fase, 3×25A' }
const METERKAST: SchouwingVeld = { sleutel: 'ruimte_meterkast', label: 'Ruimte in meterkast', placeholder: 'bv. 2 groepen vrij' }
const WIFI: SchouwingVeld = { sleutel: 'wifi', label: 'Wifi bij plek', placeholder: 'Ja / nee' }

export const SCHOUWING_VELDEN: Record<ProjectSoort, SchouwingVeld[]> = {
  thuisbatterij: [
    AANSLUITING,
    METERKAST,
    { sleutel: 'plek', label: 'Plek batterij', placeholder: 'bv. garage, wand bij meterkast' },
    { sleutel: 'ventilatie', label: 'Ventilatie / brandveiligheid', placeholder: 'bv. in orde' },
    { sleutel: 'zonnepanelen', label: 'Zonnepanelen', placeholder: 'bv. ja, 12 panelen' },
    { sleutel: 'omvormer', label: 'Omvormer', placeholder: 'merk en type' },
    WIFI,
  ],
  laadpaal: [
    AANSLUITING,
    METERKAST,
    { sleutel: 'plek', label: 'Plek laadpaal', placeholder: 'bv. oprit, gevel naast voordeur' },
    { sleutel: 'kabelroute', label: 'Kabelroute / lengte', placeholder: 'bv. via kruipruimte, ca. 12 m' },
    WIFI,
  ],
  standaard: [
    AANSLUITING,
    METERKAST,
    { sleutel: 'bijzonderheden', label: 'Bijzonderheden', placeholder: 'wat valt op?' },
  ],
}

/** Opleverpunt "opleverrapport getekend" wordt automatisch afgevinkt door een getekend rapport. */
export const RAPPORT_GETEKEND = 'rapport_getekend'

export const OPLEVER_PUNTEN: Record<ProjectSoort, OpleverPunt[]> = {
  thuisbatterij: [
    { sleutel: 'serienummers', label: 'Serienummers batterij en omvormer', invoer: 'Serienummers' },
    { sleutel: 'metingen', label: 'Metingen en aardlektest' },
    { sleutel: 'monitoring', label: 'Monitoring-app ingesteld bij klant' },
    { sleutel: 'garantie', label: 'Garantie geregistreerd' },
    { sleutel: 'netbeheerder', label: 'Aanmelding netbeheerder' },
    { sleutel: RAPPORT_GETEKEND, label: 'Opleverrapport getekend door klant' },
  ],
  laadpaal: [
    { sleutel: 'serienummers', label: 'Serienummer laadpaal', invoer: 'Serienummer' },
    { sleutel: 'metingen', label: 'Metingen en aardlektest' },
    { sleutel: 'app', label: 'App / laadpas ingesteld bij klant' },
    { sleutel: RAPPORT_GETEKEND, label: 'Opleverrapport getekend door klant' },
  ],
  standaard: [
    { sleutel: 'metingen', label: 'Metingen gedaan' },
    { sleutel: RAPPORT_GETEKEND, label: 'Opleverrapport getekend door klant' },
  ],
}

/** Stappen van een project. `handmatig` = af te vinken; de rest volgt uit de gegevens. */
export const STAPPEN = [
  { sleutel: 'aanvraag', label: 'Aanvraag', handmatig: false },
  { sleutel: 'schouwing', label: 'Schouwing', handmatig: false },
  { sleutel: 'offerte', label: 'Offerte', handmatig: false },
  { sleutel: 'akkoord', label: 'Akkoord + voorschot', handmatig: false },
  { sleutel: 'inkoop', label: 'Inkoop', handmatig: true },
  { sleutel: 'installatie', label: 'Installatie', handmatig: true },
  { sleutel: 'oplevering', label: 'Oplevering', handmatig: false },
  { sleutel: 'nazorg', label: 'Nazorg', handmatig: true },
] as const
export type StapSleutel = (typeof STAPPEN)[number]['sleutel']
export const HANDMATIGE_STAPPEN = STAPPEN.filter(s => s.handmatig).map(s => s.sleutel) as string[]

export type Foto = { url: string; titel: string; op: string }
export type OpleverStand = Record<string, { gedaan: boolean; op?: string; waarde?: string }>

export type Dossier = {
  klus_id: number
  /** Vrije tekst van de schouwing (sleutel → tekst). De vaste velden staan in schouwing_vast. */
  schouwing: Record<string, string>
  /** Vaste schouwingsvelden (project_dossier.schouwing.vast); oude schouwingen: leeg. Zie lib/schouwing-offerte.ts */
  schouwing_vast: Record<string, string | number>
  schouwing_op: string | null
  fotos: Foto[]
  stappen: Record<string, string>   // sleutel → datum afgevinkt (alleen handmatige stappen)
  oplevering: OpleverStand
}

export type Aantekening = { id: number; tekst: string; aangemaakt_op: string }

let _ensured: Promise<void> | null = null
/** Eén keer per serverinstantie; gelijktijdige aanroepen wachten op dezelfde migratie. */
export function ensureDossierTabellen(): Promise<void> {
  if (!_ensured) _ensured = maakTabellen().catch(err => { _ensured = null; throw err })
  return _ensured
}

async function maakTabellen(): Promise<void> {
  await sql`
    CREATE TABLE IF NOT EXISTS project_dossier (
      klus_id       INTEGER PRIMARY KEY REFERENCES klussen(id) ON DELETE CASCADE,
      schouwing     JSONB NOT NULL DEFAULT '{}',
      schouwing_op  DATE,
      fotos         JSONB NOT NULL DEFAULT '[]',
      stappen       JSONB NOT NULL DEFAULT '{}',
      oplevering    JSONB NOT NULL DEFAULT '{}',
      bijgewerkt_op TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
  await sql`
    CREATE TABLE IF NOT EXISTS project_aantekeningen (
      id            SERIAL PRIMARY KEY,
      klus_id       INTEGER NOT NULL REFERENCES klussen(id) ON DELETE CASCADE,
      tekst         TEXT NOT NULL,
      aangemaakt_op TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
  await sql`CREATE INDEX IF NOT EXISTS idx_project_aantekeningen_klus ON project_aantekeningen(klus_id)`
}

const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, any> : {})
const lijst = (v: unknown) => (Array.isArray(v) ? v : [])

export async function haalDossier(klusId: number): Promise<Dossier> {
  await ensureDossierTabellen()
  const rows = await sql`SELECT * FROM project_dossier WHERE klus_id = ${klusId}`
  const r: any = rows[0] ?? {}
  return {
    klus_id: klusId,
    schouwing: Object.fromEntries(Object.entries(obj(r.schouwing)).filter(([, v]) => typeof v === 'string')) as Record<string, string>,
    schouwing_vast: leesVast(r.schouwing),
    schouwing_op: r.schouwing_op ? String(r.schouwing_op instanceof Date ? r.schouwing_op.toISOString() : r.schouwing_op).slice(0, 10) : null,
    fotos: lijst(r.fotos),
    stappen: obj(r.stappen),
    oplevering: obj(r.oplevering),
  }
}

export async function haalAantekeningen(klusId: number): Promise<Aantekening[]> {
  await ensureDossierTabellen()
  const rows = await sql`SELECT id, tekst, aangemaakt_op FROM project_aantekeningen WHERE klus_id = ${klusId} ORDER BY aangemaakt_op DESC, id DESC`
  return rows.map((r: any) => ({ id: r.id, tekst: r.tekst, aangemaakt_op: new Date(r.aangemaakt_op).toISOString() }))
}

/** Zorgt dat er een dossierrij is (voor updates). */
export async function zorgVoorDossier(klusId: number): Promise<void> {
  await ensureDossierTabellen()
  await sql`INSERT INTO project_dossier (klus_id) VALUES (${klusId}) ON CONFLICT (klus_id) DO NOTHING`
}
