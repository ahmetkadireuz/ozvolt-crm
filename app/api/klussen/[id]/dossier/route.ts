import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { requireSession } from '@/lib/session'
import { HANDMATIGE_STAPPEN, OPLEVER_PUNTEN, zorgVoorDossier } from '@/lib/project-dossier'
import { werkProjectstatusBijVeilig } from '@/lib/projectstatus'
import { vandaagSleutel } from '@/lib/tijd'
import { leesJson } from '@/lib/validatie'
import { normaliseerVast } from '@/lib/schouwing-offerte'

const sleutelOk = (k: unknown): k is string => typeof k === 'string' && /^[a-z_]{1,40}$/.test(k)

/*
 * PATCH /api/klussen/[id]/dossier — één wijziging per aanvraag:
 *   { schouwing: { sleutel: waarde, ... } }      velden samenvoegen (vrije tekst)
 *   { schouwing_vast: { sleutel: waarde, ... } } vaste velden samenvoegen in schouwing.vast (null = wissen)
 *   { schouwing_gedaan: true | false }           schouwingsdatum (vandaag) zetten of wissen
 *   { stap: 'inkoop', gedaan: true | false }     handmatige stap afvinken
 *   { oplevering: { sleutel, gedaan?, waarde? } } opleverpunt bijwerken
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const klusId = parseInt((await params).id)
  if (!Number.isFinite(klusId)) return NextResponse.json({ error: 'Ongeldig id' }, { status: 400 })
  const gelezen = await leesJson<Record<string, any>>(req, { maxBytes: 100_000 })
  if (!gelezen.ok) return gelezen.antwoord
  const body = gelezen.data

  const bestaat = await sql`SELECT 1 FROM klussen WHERE id = ${klusId}`
  if (!bestaat[0]) return NextResponse.json({ error: 'Project niet gevonden' }, { status: 404 })
  await zorgVoorDossier(klusId)

  if (body.schouwing && typeof body.schouwing === 'object') {
    const schoon: Record<string, string> = {}
    for (const [k, v] of Object.entries(body.schouwing)) {
      // 'vast' is gereserveerd voor de vaste velden (object), nooit overschrijven met tekst
      if (sleutelOk(k) && k !== 'vast') schoon[k] = String(v ?? '').slice(0, 300)
    }
    await sql`UPDATE project_dossier SET schouwing = schouwing || ${JSON.stringify(schoon)}::jsonb, bijgewerkt_op = NOW() WHERE klus_id = ${klusId}`
  } else if (body.schouwing_vast && typeof body.schouwing_vast === 'object') {
    const n = normaliseerVast(body.schouwing_vast)
    const zet = Object.fromEntries(Object.entries(n).filter(([, v]) => v !== null))
    const wis = Object.keys(n).filter(k => n[k] === null)
    if (Object.keys(n).length === 0) return NextResponse.json({ error: 'Onbekend schouwingsveld' }, { status: 400 })
    // Oude schouwingen hebben geen 'vast' (of iets anders dan een object): dan beginnen met een leeg object
    await sql`
      UPDATE project_dossier SET schouwing = jsonb_set(
        schouwing,
        '{vast}',
        ((CASE WHEN jsonb_typeof(schouwing->'vast') = 'object' THEN schouwing->'vast' ELSE '{}'::jsonb END)
          || ${JSON.stringify(zet)}::jsonb) - ${wis}::text[],
        true),
        bijgewerkt_op = NOW()
      WHERE klus_id = ${klusId}`
  } else if (typeof body.schouwing_gedaan === 'boolean') {
    await sql`UPDATE project_dossier SET schouwing_op = ${body.schouwing_gedaan ? vandaagSleutel() : null}, bijgewerkt_op = NOW() WHERE klus_id = ${klusId}`
  } else if (typeof body.stap === 'string' && typeof body.gedaan === 'boolean') {
    if (!HANDMATIGE_STAPPEN.includes(body.stap)) return NextResponse.json({ error: 'Deze stap volgt vanzelf uit het project' }, { status: 400 })
    if (body.gedaan) {
      await sql`UPDATE project_dossier SET stappen = stappen || jsonb_build_object(${body.stap}::text, ${vandaagSleutel()}::text), bijgewerkt_op = NOW() WHERE klus_id = ${klusId}`
    } else {
      await sql`UPDATE project_dossier SET stappen = stappen - ${body.stap}::text, bijgewerkt_op = NOW() WHERE klus_id = ${klusId}`
    }
  } else if (body.oplevering && sleutelOk(body.oplevering.sleutel)) {
    const o = body.oplevering
    const huidig = await sql`SELECT oplevering -> ${o.sleutel}::text AS v FROM project_dossier WHERE klus_id = ${klusId}`
    const oud = (huidig[0]?.v && typeof huidig[0].v === 'object') ? huidig[0].v : {}
    const nieuw = {
      ...oud,
      ...(typeof o.gedaan === 'boolean' ? { gedaan: o.gedaan, op: o.gedaan ? vandaagSleutel() : undefined } : {}),
      ...(typeof o.waarde === 'string' ? { waarde: o.waarde.slice(0, 500) } : {}),
    }
    // Punten met een invoerveld (bv. serienummers) pas afvinken als er iets is ingevuld
    const vraagtInvoer = Object.values(OPLEVER_PUNTEN).some(lijst => lijst.some(p => p.sleutel === o.sleutel && p.invoer))
    if (vraagtInvoer && nieuw.gedaan && !String(nieuw.waarde ?? '').trim()) {
      return NextResponse.json({ error: 'Vul eerst minstens één serienummer in' }, { status: 400 })
    }
    await sql`UPDATE project_dossier SET oplevering = jsonb_set(oplevering, ARRAY[${o.sleutel}::text], ${JSON.stringify(nieuw)}::jsonb, true), bijgewerkt_op = NOW() WHERE klus_id = ${klusId}`
  } else {
    return NextResponse.json({ error: 'Onbekende wijziging' }, { status: 400 })
  }
  // Schouwing gedaan / opleverlijst compleet zet het project vooruit (nooit terug)
  await werkProjectstatusBijVeilig(klusId)
  return NextResponse.json({ ok: true })
}
