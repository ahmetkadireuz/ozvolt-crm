import { NextRequest, NextResponse } from 'next/server'
import { sql, berekenTotalen, formatEuro } from '@/lib/db'
import { requireSession } from '@/lib/session'
import { sendMail, factuurMailHtml, mailFoutTekst } from '@/lib/mail'
import { logVerzending } from '@/lib/verzendlog'
import { genereerFactuurPDF } from '@/lib/pdf-factuur'
import { maakDefinitief } from '@/lib/factuur-definitief'
import { eindfactuurVersturenGeblokkeerd, logFactuur } from '@/lib/facturen'
import { idealAan } from '@/lib/betalen'
import { ensureTikkieKolommen, tikkieLinkVoorKlant } from '@/lib/tikkie'
import { betaalProvider } from '@/lib/betalen'
import { raboBetaalLink } from '@/lib/betaalpogingen'
import { haalKlantBlok } from '@/lib/klant-gegevens'
import { formatDatum } from '@/lib/tijd'
import { eigenFoutmelding } from '@/lib/foutmelding'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const { id } = await params
  const factuurId = parseInt(id)

  const haal = () => sql`
    SELECT f.*, kt.naam AS klant_naam, kt.email AS klant_email,
           kt.telefoon AS klant_telefoon, kt.locatie AS klant_adres,
           kt.type AS klant_type
    FROM facturen f JOIN klanten kt ON kt.id = f.klant_id
    WHERE f.id = ${factuurId}
  `
  const vooraf = (await haal())[0]
  if (!vooraf) return NextResponse.json({ error: 'Niet gevonden' }, { status: 404 })
  if (vooraf.is_demo) return NextResponse.json({ error: 'Demo-factuur: deze wordt nooit verstuurd' }, { status: 400 })
  if (!vooraf.klant_email) return NextResponse.json({ error: 'Geen e-mailadres' }, { status: 400 })
  if (vooraf.status === 'vervallen') return NextResponse.json({ error: 'Deze factuur is vervallen en kan niet verstuurd worden' }, { status: 409 })

  // 50/50: "Eindfactuur versturen" (bij oplevering) kan pas als de voorschotfactuur de deur uit is
  if (vooraf.soort === 'eind' && vooraf.status === 'concept') {
    const voorschot = vooraf.gekoppelde_factuur_id
      ? (await sql`SELECT id, status FROM facturen WHERE id = ${vooraf.gekoppelde_factuur_id}`)[0] : null
    const blok = eindfactuurVersturenGeblokkeerd(vooraf, voorschot)
    if (blok) return NextResponse.json({ error: `Eindfactuur versturen kan niet: ${blok}` }, { status: 409 })
  }

  // Nummer + factuurdatum vandaag vastleggen vóór het mailen (het nummer staat in de mail en de pdf).
  // De status gaat pas na een gelukte mail om; Moneybird ook pas daarna.
  await maakDefinitief(factuurId, { status: vooraf.status === 'concept' ? 'concept' : undefined, sync: false, reden: 'versturen' })
  const factuur = (await haal())[0]
  const isCredit = factuur.soort === 'credit'
  const origineel = isCredit && factuur.gecrediteerd_factuur_id
    ? (await sql`SELECT factuurnummer FROM facturen WHERE id = ${factuur.gecrediteerd_factuur_id}`)[0]?.factuurnummer ?? null
    : null

  const regels = Array.isArray(factuur.regels) ? factuur.regels : []
  const totalen = berekenTotalen(regels, 0, factuur.btw_pct)
  const vervalDatum = new Date(factuur.factuurdatum)
  vervalDatum.setDate(vervalDatum.getDate() + (factuur.betalingstermijn ?? 14))

  // iDEAL-link alleen meesturen als iDEAL aanstaat; standaard betaalt de klant direct via overschrijving
  const betaalUrl: string | null = idealAan() && !isCredit ? (factuur.betaal_url ?? null) : null

  // Status pas op 'verstuurd' ná een gelukte mail (zie onder); een mislukte mail verandert de status niet.

  // Betaallink voor déze (deel)factuur: Rabo-link, of (overschrijving) alleen een al bestaande Tikkie
  let tikkieUrl: string | null = null
  let tikkieFout: string | null = null
  const oudeStijl5050 = !!factuur.betaling_50_50 && (factuur.soort ?? 'normaal') === 'normaal'
  const rabo = betaalProvider() === 'rabo'
  if (rabo && !oudeStijl5050 && totalen.inclBtw > 0 && factuur.status !== 'betaald') {
    // Rabo: vaste eigen betaallink; de Rabo-order komt pas bij "Betalen" (voor het actuele bedrag)
    try {
      const vers = (await sql`SELECT * FROM facturen WHERE id = ${factuurId}`)[0]
      // Link voor de factuur zoals hij straks verstuurd is (de status zelf gaat pas na de mail om)
      tikkieUrl = await raboBetaalLink(vers ? { ...vers, status: vers.status === 'concept' ? 'verstuurd' : vers.status } : vers)
      if (!tikkieUrl) tikkieFout = 'Rabo Smart Pay is niet ingesteld (RABO_SMARTPAY_*)'
    } catch (err) {
      // Alleen eigen meldingen (bv. RaboFout) naar de gebruiker; DB-/driverfouten generiek (wel gelogd)
      tikkieFout = eigenFoutmelding(err, 'Betaallink maken mislukt', '[betaallink bij versturen]')
      console.error('[betaallink bij versturen]', tikkieFout)
    }
  } else if (!rabo && !oudeStijl5050 && totalen.inclBtw > 0 && factuur.status !== 'betaald') {
    // Overschrijving: geen nieuwe Tikkie; alleen een al bestaande geldige Tikkie gaat nog mee
    await ensureTikkieKolommen()
    tikkieUrl = tikkieLinkVoorKlant({ ...factuur, status: 'verstuurd' })
  }


  // Adresblok (zakelijk: bedrijfsnaam, t.a.v., KvK, btw-nummer)
  const klantBlok = await haalKlantBlok(factuur.klant_id, factuur.klant_naam)

  // Genereer PDF bijlage
  let pdfBuffer: Buffer | null = null
  try {
    pdfBuffer = await genereerFactuurPDF({
      factuurnummer: factuur.factuurnummer,
      klantNaam: factuur.klant_naam,
      klantEmail: factuur.klant_email,
      klantAdres: factuur.klant_adres,
      klantTelefoon: factuur.klant_telefoon,
      klantBlok,
      factuurdatum: factuur.factuurdatum,
      betalingstermijn: factuur.betalingstermijn ?? 14,
      regels,
      btwPct: Number(factuur.btw_pct ?? 21),
      notities: factuur.notities,
      status: factuur.status === 'betaald' && !isCredit ? 'betaald' : 'verstuurd',
      creditBij: origineel,
      betaalUrl,
      tikkieUrl,
      betaalSoort: rabo ? 'rabo' : 'tikkie',
    })
  } catch (e) {
    console.error('[pdf genereren]', e)
  }

  try {
    await sendMail({
      to: factuur.klant_email,
      subject: isCredit
        ? `Creditnota ${factuur.factuurnummer} bij factuur ${origineel ?? ''} — Ozvolt Elektrotechniek`
        : `Betaalnota ${factuur.factuurnummer} — Ozvolt Elektrotechniek`,
      html: factuurMailHtml({
        klantNaam: factuur.klant_naam,
        factuurNr: factuur.factuurnummer,
        bedrag: formatEuro(totalen.inclBtw),
        bedragExBtw: formatEuro(totalen.naTotaal),
        klantBlok,
        vervaldatum: formatDatum(vervalDatum),
        betaalUrl: betaalUrl ?? undefined,
        tikkieUrl: tikkieUrl ?? undefined,
        betaalSoort: rabo ? 'rabo' : 'tikkie',
        creditBij: origineel,
      }),
      attachments: pdfBuffer
        ? [{ filename: `${factuur.factuurnummer}.pdf`, content: pdfBuffer, contentType: 'application/pdf' }]
        : undefined,
    })
  } catch (err) {
    // Mail mislukt: nummer en datum liggen vast (de factuur kan opnieuw verstuurd worden, niet verwijderd),
    // maar de status blijft zoals hij was en er gaat niets naar Moneybird.
    console.error('[mail/factuur versturen]', err)
    const fout = mailFoutTekst(err)
    await logVerzending({ soort: 'factuur', refId: factuurId, ok: false, ontvanger: factuur.klant_email, fout })
    await logFactuur(factuurId, 'versturen_mislukt', { nieuw: factuur.klant_email, reden: fout })
    return NextResponse.json({ error: fout, naar: factuur.klant_email, factuurnummer: factuur.factuurnummer }, { status: 502 })
  }

  // Gelukt: nu pas op verstuurd (een betaalde of te late factuur houdt zijn status) en naar Moneybird
  // (idempotent: staat hij er al, dan geen tweede; een fout wordt bewaard en gemeld, nooit blokkerend).
  const na = await maakDefinitief(factuurId, {
    status: factuur.status === 'concept' ? 'verstuurd' : undefined, reden: 'versturen',
  })
  await logVerzending({ soort: 'factuur', refId: factuurId, ok: true, ontvanger: factuur.klant_email })
  await logFactuur(factuurId, 'versturen', { nieuw: factuur.klant_email })
  const moneybirdResultaat = na.moneybird

  return NextResponse.json({ ok: true, naar: factuur.klant_email, moneybird: moneybirdResultaat, tikkie: { url: tikkieUrl, fout: tikkieFout } })
}
