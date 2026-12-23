import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { requireSession } from '@/lib/session'
import {
  ensureFactuurKolommen, isGesplitst, isTestNummer, logFactuur, verwijderConcept, VERWIJDEREN_GEWEIGERD,
} from '@/lib/facturen'
import { maakDefinitief, naBetaling } from '@/lib/factuur-definitief'
import { ensureTikkieKolommen } from '@/lib/tikkie'
import { werkProjectstatusBijVoorFactuur } from '@/lib/projectstatus'
import { leesJson, tekst, getal, datum as leesDatum, ValidatieFout } from '@/lib/validatie'
import { valideer } from '@/lib/invoer'

// 'vervallen' gaat via /vervallen (met verplichte reden), een creditnota via /crediteren
const VALID_STATUSES = ['concept', 'verstuurd', 'betaald', 'te_laat']

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const { id } = await params
  const factuurId = parseInt(id)
  if (isNaN(factuurId)) return NextResponse.json({ error: 'Ongeldig ID' }, { status: 400 })
  const gelezen = await leesJson(req)
  if (!gelezen.ok) return gelezen.antwoord
  const body = gelezen.data as Record<string, any>
  // Alleen invoer begrenzen; de factuurregels zelf volgen de bestaande controles hieronder
  const v = valideer(() => {
    if (body.notities !== undefined && body.notities !== null) tekst(body.notities, { veld: 'Notities', max: 10_000 })
    if (body.betalingstermijn !== undefined && body.betalingstermijn !== null) getal(body.betalingstermijn, { veld: 'Betalingstermijn', min: 0, max: 365, geheel: true })
    if (body.btw_pct !== undefined && body.btw_pct !== null) getal(body.btw_pct, { veld: 'Btw-percentage', min: 0, max: 100 })
    if (body.factuurdatum) leesDatum(String(body.factuurdatum).slice(0, 10), { veld: 'Factuurdatum' })
    if (body.regels !== undefined && body.regels !== null && (!Array.isArray(body.regels) || body.regels.length > 500)) {
      throw new ValidatieFout('regels', 'Regels zijn ongeldig (maximaal 500)')
    }
    return true
  })
  if (!v.ok) return v.antwoord

  await ensureFactuurKolommen()
  const huidig = (await sql`SELECT * FROM facturen WHERE id = ${factuurId}`)[0]
  if (!huidig) return NextResponse.json({ error: 'Factuur niet gevonden' }, { status: 404 })

  if (body.status && VALID_STATUSES.includes(body.status)) {
    const nieuw: string = body.status
    if (nieuw === huidig.status) return NextResponse.json({ ok: true })
    if (huidig.status === 'vervallen') {
      return NextResponse.json({ error: 'Deze factuur is vervallen; de status ligt vast.' }, { status: 409 })
    }
    if (huidig.soort === 'credit') {
      return NextResponse.json({ error: 'De status van een creditnota ligt vast.' }, { status: 409 })
    }
    if (nieuw === 'concept') {
      // Een definitieve factuur houdt zijn nummer en gaat nooit terug naar concept
      if ((huidig.factuurnummer && !isTestNummer(huidig.factuurnummer)) || huidig.moneybird_id) {
        return NextResponse.json({
          error: 'Een definitieve factuur kan niet terug naar concept — crediteer hem of zet hem op vervallen',
        }, { status: 409 })
      }
      await sql`UPDATE facturen SET status = 'concept', bijgewerkt_op = NOW() WHERE id = ${factuurId}`
      await logFactuur(factuurId, 'status', { oud: huidig.status, nieuw: 'concept' })
      return NextResponse.json({ ok: true })
    }
    // Uit 'betaald' terug: betaalmoment vergeten (een betaling die al in Moneybird staat blijft gemarkeerd)
    if (huidig.status === 'betaald') {
      await sql`UPDATE facturen SET betaald_via = NULL, betaald_op = NULL WHERE id = ${factuurId}`
    }
    // Verstuurd/te laat/betaald = definitief: nummer, factuurdatum vandaag (als hij nog concept was) en Moneybird.
    // De eindfactuur bij 50/50 gaat niet meer mee: die volgt pas bij "Eindfactuur versturen".
    const r = await maakDefinitief(factuurId, { status: nieuw as 'verstuurd' | 'te_laat' | 'betaald', reden: 'handmatig' })
    if (nieuw === 'betaald') {
      await naBetaling(factuurId, 'handmatig')
      await werkProjectstatusBijVoorFactuur(factuurId).catch(err => console.error('[facturen] projectstatus', err))
    }
    return NextResponse.json({ ok: true, factuurnummer: r.factuurnummer, moneybird: r.moneybird })
  }

  if (huidig.status === 'vervallen' || huidig.soort === 'credit') {
    return NextResponse.json({ error: huidig.soort === 'credit' ? 'Een creditnota kan niet gewijzigd worden.' : 'Een vervallen factuur kan niet gewijzigd worden.' }, { status: 409 })
  }

  // Definitief (nummer + niet meer concept) = vast: regels, btw en factuurdatum worden nooit meer
  // overschreven, ook niet als de Moneybird-sync mislukte. Notities en termijn mogen wel.
  const vast = huidig.status !== 'concept' && !!huidig.factuurnummer
  if (vast && !isGesplitst(huidig)) {
    const regelsAnders = body.regels !== undefined && JSON.stringify(body.regels ?? []) !== JSON.stringify(huidig.regels ?? [])
    const btwAnders = body.btw_pct !== undefined && Number(body.btw_pct) !== Number(huidig.btw_pct ?? 21)
    const datumAnders = body.factuurdatum && String(body.factuurdatum).slice(0, 10) !== new Date(huidig.factuurdatum).toISOString().slice(0, 10)
    if (regelsAnders || btwAnders || datumAnders) {
      return NextResponse.json({
        error: 'Deze factuur is definitief: regels, btw en datum liggen vast. Crediteer hem en maak een nieuwe factuur.',
        vast: true,
      }, { status: 409 })
    }
    await sql`
      UPDATE facturen SET betalingstermijn = ${body.betalingstermijn ?? huidig.betalingstermijn ?? 14},
        notities = ${body.notities || null}, bijgewerkt_op = NOW()
      WHERE id = ${factuurId}
    `
    return NextResponse.json({ ok: true })
  }

  // Voorschot-/eindfactuur: regels en btw liggen vast (ze horen bij de andere helft van de splitsing).
  // Alleen datum, betalingstermijn en notities zijn nog te wijzigen.
  if (isGesplitst(huidig)) {
    if (body.regels !== undefined || body.btw_pct !== undefined) {
      return NextResponse.json({
        error: 'Gesplitste factuur: maak de splitsing ongedaan om regels te wijzigen. Herlaad de pagina en probeer het opnieuw.',
        gesplitst: true,
      }, { status: 409 })
    }
    const bijgewerkt = await sql`
      UPDATE facturen SET
        factuurdatum = ${vast ? huidig.factuurdatum : body.factuurdatum},
        betalingstermijn = ${body.betalingstermijn ?? huidig.betalingstermijn ?? 14},
        notities = ${body.notities || null},
        bijgewerkt_op = NOW()
      WHERE id = ${factuurId}
      RETURNING id
    `
    if (!bijgewerkt[0]) return NextResponse.json({ error: 'Factuur niet gevonden' }, { status: 404 })
    // Opslaan laat een concept concept (geen nummer, niet naar Moneybird): definitief pas bij versturen,
    // een statuswijziging, een betaallink of de knop "Definitief maken".
    return NextResponse.json({ ok: true })
  }

  const regels = Array.isArray(body.regels) ? body.regels : []
  const btw = Number(body.btw_pct ?? 21)

  // De klant van een factuur komt van het project en wordt hier niet los gewijzigd.
  // soort = 'normaal' in de WHERE: een gelijktijdige splitsing kan niet alsnog overschreven worden.
  // moneybird_id IS NULL: een factuur die intussen in Moneybird staat wordt nooit overschreven.
  const r = await sql`
    UPDATE facturen SET
      factuurdatum = ${body.factuurdatum},
      betalingstermijn = ${body.betalingstermijn ?? huidig.betalingstermijn ?? 14},
      regels = ${JSON.stringify(regels)}::jsonb,
      btw_pct = ${btw},
      notities = ${body.notities || null},
      bijgewerkt_op = NOW()
    WHERE id = ${factuurId} AND soort = 'normaal' AND moneybird_id IS NULL AND status NOT IN ('betaald', 'vervallen')
    RETURNING id
  `
  if (!r[0]) {
    return NextResponse.json({ error: 'Opslaan kan niet: de factuur is intussen gesplitst, betaald of naar Moneybird gestuurd. Herlaad de pagina.' }, { status: 409 })
  }
  // Opslaan laat een concept concept, ook met een bedrag: geen nummer en niet naar Moneybird.
  // Een definitieve factuur kwam hierboven al langs (vast). Zie maakDefinitief voor wanneer het wel gebeurt.
  return NextResponse.json({ ok: true })
}

/** Alleen een concept zonder nummer, zonder Moneybird en zonder Tikkie/Rabo-poging mag weg. */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const { id } = await params
  const factuurId = parseInt(id)
  if (isNaN(factuurId)) return NextResponse.json({ error: 'Ongeldig ID' }, { status: 400 })
  // Kolommen van Tikkie/betaallinks/Moneybird moeten bestaan voor de controle
  await ensureFactuurKolommen()
  await ensureTikkieKolommen()
  await sql`ALTER TABLE facturen ADD COLUMN IF NOT EXISTS moneybird_id VARCHAR(64) DEFAULT NULL`
  const f = (await sql`SELECT id, klus_id FROM facturen WHERE id = ${factuurId}`)[0]
  if (!f) return NextResponse.json({ error: 'Factuur niet gevonden' }, { status: 404 })
  const reden = await verwijderConcept(factuurId)
  if (reden) return NextResponse.json({ error: reden === VERWIJDEREN_GEWEIGERD ? VERWIJDEREN_GEWEIGERD : reden }, { status: 409 })
  console.log('[facturen] concept verwijderd', JSON.stringify({ id: factuurId, klus_id: f.klus_id }))
  return NextResponse.json({ ok: true })
}
