import { NextRequest, NextResponse } from 'next/server'
import { sql, berekenTotalen } from '@/lib/db'
import { requireSession } from '@/lib/session'
import { ensureFactuurKolommen, hoogsteFactuurnummers, isGesplitst, verwijderenGeblokkeerd, zetEindfactuurMeeOpen } from '@/lib/facturen'
import { ensureTikkieKolommen } from '@/lib/tikkie'
import { werkProjectstatusBijVoorFactuur } from '@/lib/projectstatus'

const VALID_STATUSES = ['concept','verstuurd','betaald','te_laat']

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const { id } = await params
  const factuurId = parseInt(id)
  const body = await req.json()

  if (body.status && VALID_STATUSES.includes(body.status)) {
    await sql`UPDATE facturen SET status = ${body.status}, bijgewerkt_op = NOW() WHERE id = ${factuurId}`
    // 50/50: voorschotfactuur open = eindfactuur ook open (bewust terug naar concept blijft mogelijk)
    if (body.status !== 'concept') { await ensureFactuurKolommen(); await zetEindfactuurMeeOpen(factuurId) }
    if (body.status === 'betaald') await werkProjectstatusBijVoorFactuur(factuurId)
    return NextResponse.json({ ok: true })
  }

  await ensureFactuurKolommen()
  const huidig = (await sql`SELECT soort FROM facturen WHERE id = ${factuurId}`)[0]
  if (!huidig) return NextResponse.json({ error: 'Factuur niet gevonden' }, { status: 404 })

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
        factuurdatum = ${body.factuurdatum},
        betalingstermijn = ${body.betalingstermijn ?? 14},
        notities = ${body.notities || null},
        bijgewerkt_op = NOW()
      WHERE id = ${factuurId}
      RETURNING regels, btw_pct
    `
    // Voorschotfactuur: opslaan = open en zichtbaar voor de klant (zoals een gewone factuur).
    // De eindfactuur wordt nooit los op verstuurd gezet: hij volgt de voorschotfactuur,
    // zodat beide termijnen tegelijk in het klantportaal te betalen zijn.
    if (huidig.soort === 'voorschot' && berekenTotalen(bijgewerkt[0]?.regels ?? [], 0, Number(bijgewerkt[0]?.btw_pct ?? 21)).inclBtw > 0) {
      await sql`UPDATE facturen SET status = 'verstuurd' WHERE id = ${factuurId} AND status = 'concept'`
    }
    await zetEindfactuurMeeOpen(factuurId)
    return NextResponse.json({ ok: true })
  }

  const regels = Array.isArray(body.regels) ? body.regels : []
  const btw = Number(body.btw_pct ?? 21)

  // De klant van een factuur komt van het project en wordt hier niet los gewijzigd.
  // soort = 'normaal' in de WHERE: een gelijktijdige splitsing kan niet alsnog overschreven worden.
  await sql`
    UPDATE facturen SET
      factuurdatum = ${body.factuurdatum},
      betalingstermijn = ${body.betalingstermijn ?? 14},
      regels = ${JSON.stringify(regels)}::jsonb,
      btw_pct = ${btw},
      notities = ${body.notities || null},
      bijgewerkt_op = NOW()
    WHERE id = ${factuurId} AND soort = 'normaal'
  `
  // Opgeslagen factuur met een bedrag = open en direct zichtbaar in het klantportaal
  // (geen handmatige stap 'verstuurd' meer nodig)
  if (berekenTotalen(regels, 0, btw).inclBtw > 0) {
    await sql`UPDATE facturen SET status = 'verstuurd' WHERE id = ${factuurId} AND status = 'concept' AND soort = 'normaal'`
  }
  return NextResponse.json({ ok: true })
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const { id } = await params
  const factuurId = parseInt(id)
  if (!Number.isFinite(factuurId)) return NextResponse.json({ error: 'Ongeldig id' }, { status: 400 })

  // Alleen een nooit verstuurd concept met het laatst uitgegeven nummer (zie verwijderenGeblokkeerd).
  // Kolommen van Tikkie/betaallinks/Moneybird moeten bestaan voor de controle.
  await ensureFactuurKolommen()
  await ensureTikkieKolommen()
  await sql`ALTER TABLE facturen ADD COLUMN IF NOT EXISTS moneybird_id VARCHAR(64) DEFAULT NULL`
  const f = (await sql`SELECT * FROM facturen WHERE id = ${factuurId}`)[0]
  if (!f) return NextResponse.json({ error: 'Factuur niet gevonden' }, { status: 404 })
  const blokkade = verwijderenGeblokkeerd(f, await hoogsteFactuurnummers())
  if (blokkade) return NextResponse.json({ error: blokkade }, { status: 409 })

  // Nogmaals de voorwaarden in de DELETE zelf, zodat een gelijktijdige verzending/betaling niet verloren gaat
  const weg = await sql`
    DELETE FROM facturen
    WHERE id = ${factuurId} AND status = 'concept' AND moneybird_id IS NULL
      AND tikkie_token IS NULL AND tikkie_betaald_op IS NULL
    RETURNING id, factuurnummer
  `
  if (!weg[0]) return NextResponse.json({ error: 'De factuur is intussen gewijzigd (verstuurd of betaald) en is niet verwijderd.' }, { status: 409 })
  console.log('[facturen] concept verwijderd', JSON.stringify({ id: factuurId, factuurnummer: weg[0].factuurnummer, klus_id: f.klus_id }))
  return NextResponse.json({ ok: true })
}
