import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { requireSession } from '@/lib/session'
import crypto from 'crypto'
import { ensureUoKolom } from '@/lib/offerte-sjablonen'
import { parseUoItems } from '@/lib/uitgangspunten'
import { bewaarInkoopInRegels, rolUitSessie } from '@/lib/producten-shared'
import { batterijVoorOpslaan, ensureBatterijKolom } from '@/lib/thuisbatterij-server'
import { legLaadpaalVast } from '@/lib/laadpaal-server'
import { leesBedrag, rondCenten } from '@/lib/bedrag'
import { berekenTotalen } from '@/lib/utils'
import { ensurePakketIdsKolom, leesPakketIds } from '@/lib/pakketten'
import { leesJson, tekst, getal, parseId, datum as leesDatum, MAX_OMSCHRIJVING, ValidatieFout } from '@/lib/validatie'
import { itemLijst, optioneleUrl, valideer } from '@/lib/invoer'

/** Datum uit het formulier ('JJJJ-MM-DD', of een ISO-moment waarvan alleen de datum telt) */
const datumVeld = (v: unknown, veld: string, verplicht = false) =>
  leesDatum(typeof v === 'string' ? v.slice(0, 10) : v, { veld, verplicht })

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const { id } = await params
  const offerteId = parseId(id)
  if (!offerteId) return NextResponse.json({ error: 'Ongeldig ID' }, { status: 400 })
  const gelezen = await leesJson(req)
  if (!gelezen.ok) return gelezen.antwoord
  const body = gelezen.data as Record<string, any>

  // Invoer begrenzen (vorm blijft gelijk; bedragen worden hieronder apart gecontroleerd)
  const v = valideer(() => {
    if (body.wa_items !== undefined) body.wa_items = itemLijst(body.wa_items, { veld: 'Werkafspraken' })
    if (body.status_notitie !== undefined && body.status_notitie !== null) tekst(body.status_notitie, { veld: 'Statusnotitie', max: MAX_OMSCHRIJVING })
    if (body.notities !== undefined && body.notities !== null) tekst(body.notities, { veld: 'Notities', max: 10_000 })
    if (body.datum !== undefined) body.datum = datumVeld(body.datum, 'Datum')
    if (body.geldig_tot !== undefined) body.geldig_tot = datumVeld(body.geldig_tot, 'Geldig tot')
    if (body.btw_pct !== undefined && body.btw_pct !== null) getal(body.btw_pct, { veld: 'Btw-percentage', min: 0, max: 100 })
    if (body.betaal_url !== undefined) body.betaal_url = optioneleUrl(body.betaal_url, 'Betaallink')
    if (body.betaal_url_2 !== undefined) body.betaal_url_2 = optioneleUrl(body.betaal_url_2, 'Betaallink 2')
    if (body.regels !== undefined && body.regels !== null) {
      if (!Array.isArray(body.regels) || body.regels.length > 500) throw new ValidatieFout('regels', 'Regels zijn ongeldig (maximaal 500)')
      for (const [i, r] of body.regels.entries()) {
        if (!r || typeof r !== 'object' || Array.isArray(r)) throw new ValidatieFout('regels', `Regel ${i + 1} is ongeldig`)
        tekst(r.omschrijving, { veld: `Omschrijving in regel ${i + 1}`, max: 1000 })
        tekst(r.beschrijving, { veld: `Beschrijving in regel ${i + 1}`, max: MAX_OMSCHRIJVING })
      }
    }
    if (body.uo_items !== undefined && Array.isArray(body.uo_items) && body.uo_items.length > 200) {
      throw new ValidatieFout('uo_items', 'Te veel uitgangspunten/opties (maximaal 200)')
    }
    return true
  })
  if (!v.ok) return v.antwoord

  // Alleen wa_items updaten (punten editor klussenpagina)
  if (body.wa_items !== undefined && Object.keys(body).length === 1) {
    await sql`UPDATE offertes SET wa_items = ${JSON.stringify(body.wa_items)}::jsonb, bijgewerkt_op = NOW() WHERE id = ${offerteId}`
    return NextResponse.json({ ok: true })
  }

  const validStatuses = ['concept','gestuurd','geaccepteerd','verlopen','geweigerd','vervangen']

  if (body.status && validStatuses.includes(body.status)) {
    // Vervangen offerte blijft vervangen (anders kan de klant hem weer tekenen); alleen de notitie mag nog
    const cur = await sql`SELECT status FROM offertes WHERE id = ${offerteId}`
    if (cur[0]?.status === 'vervangen' && body.status !== 'vervangen') {
      return NextResponse.json({ error: 'Deze offerte is vervangen door een nieuwere versie.' }, { status: 409 })
    }
    // Handmatig op geaccepteerd: laadpaalgegevens vastleggen zoals bij tekenen door de klant
    if (body.status === 'geaccepteerd') await legLaadpaalVast(offerteId)
    // Alleen status: de notitie blijft staan (een statusknop wiste hem eerder)
    if (body.status_notitie === undefined) {
      await sql`UPDATE offertes SET status = ${body.status}, bijgewerkt_op = NOW() WHERE id = ${offerteId}`
      return NextResponse.json({ ok: true })
    }
    // Probeer met status_notitie, val terug zonder als kolom nog niet bestaat
    try {
      await sql`UPDATE offertes SET status = ${body.status}, status_notitie = ${body.status_notitie ?? null}, bijgewerkt_op = NOW() WHERE id = ${offerteId}`
    } catch {
      await sql`UPDATE offertes SET status = ${body.status}, bijgewerkt_op = NOW() WHERE id = ${offerteId}`
    }
    return NextResponse.json({ ok: true })
  }

  // Volledige update
  const ruweRegels = Array.isArray(body.regels) ? body.regels : []
  const btw = Number(body.btw_pct ?? 21)

  // Bedragen controleren (Nederlandse notatie, zie lib/bedrag.ts): niets stil omzetten of op 0 zetten.
  // De melding volgt pas na de controles op vervangen/getekend hieronder.
  let invoerFout: string | null = null
  for (const [i, r] of ruweRegels.entries()) {
    const prijs = leesBedrag(r?.prijs ?? 0, { negatiefToegestaan: true, naam: `Prijs in regel ${i + 1}` })
    if (!prijs.ok) { invoerFout ??= prijs.fout; continue }
    if (!Number.isFinite(Number(r?.aantal ?? 0))) invoerFout ??= `Aantal in regel ${i + 1} is geen geldig getal`
    if (r && typeof r === 'object') r.prijs = prijs.leeg ? 0 : rondCenten(prijs.waarde)
  }
  const kortingInvoer = leesBedrag(body.korting_pct ?? 0, { naam: 'Korting' })
  const korting = kortingInvoer.ok && !kortingInvoer.leeg ? rondCenten(kortingInvoer.waarde) : 0
  if (!kortingInvoer.ok) invoerFout ??= kortingInvoer.fout
  const subtotaal = rondCenten(berekenTotalen(ruweRegels, 0, btw).subtotaal)
  if (korting > subtotaal) {
    invoerFout ??= `Korting (€ ${korting.toFixed(2).replace('.', ',')}) is hoger dan het subtotaal (€ ${subtotaal.toFixed(2).replace('.', ',')})`
  }

  const rows = await sql`SELECT * FROM offertes WHERE id = ${offerteId}`
  const huidig = rows[0]
  if (!huidig) return NextResponse.json({ error: 'Niet gevonden' }, { status: 404 })
  // Productregels: product_id + inkoop_ex blijven intern; alleen de eigenaar mag de inkoop meesturen
  const huidigeRegels = Array.isArray(huidig.regels) ? huidig.regels : []
  const regels = bewaarInkoopInRegels(ruweRegels, huidigeRegels, rolUitSessie(session))
  const currentToken = huidig.accept_token
  const token = currentToken || crypto.randomBytes(32).toString('hex')

  const waItems = Array.isArray(body.wa_items) ? body.wa_items : []

  // Vervangen offerte: niet meer te wijzigen, de nieuwe versie is leidend
  if (huidig.status === 'vervangen') {
    return NextResponse.json({ error: 'Deze offerte is vervangen door een nieuwere versie en kan niet meer worden gewijzigd.', vervangen: true }, { status: 409 })
  }

  // Getekende offerte = vastgelegde afspraak: prijzen, regels, uitgangspunten/opties en klant liggen vast.
  // De klant van een offerte komt altijd van het project en wordt hier nooit los gewijzigd.
  // Alleen de werkafspraken mogen nog bijgewerkt worden.
  if (huidig.accepted_at) {
    if (Array.isArray(body.wa_items)) {
      await sql`UPDATE offertes SET wa_items = ${JSON.stringify(waItems)}::jsonb, bijgewerkt_op = NOW() WHERE id = ${offerteId}`
    }
    return NextResponse.json({ error: 'Deze offerte is getekend en kan niet meer worden gewijzigd. Maak een nieuwe offerte voor aanpassingen.', vergrendeld: true }, { status: 409 })
  }

  if (invoerFout) return NextResponse.json({ error: invoerFout }, { status: 400 })

  // Betaalvelden alleen wijzigen als ze worden meegestuurd — het formulier stuurt ze niet mee
  const betaalUrl = body.betaal_url !== undefined ? (body.betaal_url || null) : huidig.betaal_url ?? null
  const betaalUrl2 = body.betaal_url_2 !== undefined ? (body.betaal_url_2 || null) : huidig.betaal_url_2 ?? null
  const betaling5050 = body.betaling_50_50 !== undefined ? !!body.betaling_50_50 : !!huidig.betaling_50_50

  // korting_pct bevat een bedrag in euro's; NUMERIC(5,2) liep vast boven € 999,99
  if (korting > 999.99) {
    try { await sql`ALTER TABLE offertes ALTER COLUMN korting_pct TYPE NUMERIC(10,2)` } catch (err) {
      console.error('[offertes] korting_pct verbreden mislukt:', err)
    }
  }

  try {
    await sql`
      UPDATE offertes SET
        datum = ${body.datum},
        geldig_tot = ${body.geldig_tot || null},
        regels = ${JSON.stringify(regels)}::jsonb,
        korting_pct = ${korting},
        btw_pct = ${btw},
        notities = ${body.notities || null},
        status_notitie = ${body.status_notitie !== undefined ? (body.status_notitie || null) : huidig.status_notitie ?? null},
        betaal_url = ${betaalUrl},
        betaling_50_50 = ${betaling5050},
        betaal_url_2 = ${betaalUrl2},
        wa_items = ${JSON.stringify(waItems)}::jsonb,
        accept_token = ${token},
        bijgewerkt_op = NOW()
      WHERE id = ${offerteId}
    `
  } catch {
    await sql`
      UPDATE offertes SET
        datum = ${body.datum},
        geldig_tot = ${body.geldig_tot || null},
        regels = ${JSON.stringify(regels)}::jsonb,
        korting_pct = ${korting},
        btw_pct = ${btw},
        notities = ${body.notities || null},
        betaal_url = ${betaalUrl},
        accept_token = ${token},
        bijgewerkt_op = NOW()
      WHERE id = ${offerteId}
    `
  }

  // Uitgangspunten & opties (alleen als meegestuurd; vóór acceptatie — zie lock hierboven)
  if (body.uo_items !== undefined) {
    await ensureUoKolom()
    const uoItems = parseUoItems(Array.isArray(body.uo_items) ? body.uo_items : [])
    await sql`UPDATE offertes SET uo_items = ${JSON.stringify(uoItems)}::jsonb WHERE id = ${offerteId}`
  }

  // Thuisbatterij (alleen als meegestuurd): invoer + publieke productgegevens vastleggen
  if (body.batterij !== undefined) {
    await ensureBatterijKolom()
    const batterij = await batterijVoorOpslaan(body.batterij)
    await sql`UPDATE offertes SET batterij = ${batterij ? JSON.stringify(batterij) : null}::jsonb WHERE id = ${offerteId}`
  }

  // Intern (statistiek): uit welke offertepakketten deze offerte is opgebouwd. Nooit naar klant, PDF of mail.
  if (body.pakket_ids !== undefined) {
    await ensurePakketIdsKolom()
    const ids = leesPakketIds(body.pakket_ids)
    await sql`UPDATE offertes SET pakket_ids = ${ids.length ? JSON.stringify(ids) : null}::jsonb WHERE id = ${offerteId}`
  }

  // Opslaan verandert de status niet: alleen echt versturen (mail/WhatsApp) of "Markeer als verstuurd"
  // zet een concept op 'gestuurd' (zie versturen/ en markeer-verstuurd/).
  return NextResponse.json({ ok: true })
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const { id } = await params
  const offerteId = parseId(id)
  if (!offerteId) return NextResponse.json({ error: 'Ongeldig ID' }, { status: 400 })
  await sql`DELETE FROM offertes WHERE id = ${offerteId}`
  return NextResponse.json({ ok: true })
}
