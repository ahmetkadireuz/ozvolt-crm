import { sql, berekenTotalen } from '@/lib/db'
import {
  mbHaalOfMaakContact, mbMaakFactuur, mbVerstuurFactuur, mbHaalFactuur, mbBetaalUrl,
  mbZoekFactuurOpReferentie, mbZetReferentie, mbDupliceerAlsCreditfactuur, mbMarkeerBetaald,
} from '@/lib/moneybird'
import { ensureFactuurKolommen, isTestFactuur, logFactuur } from '@/lib/facturen'
import { meld } from '@/lib/melding'

/* ============================================================
   Eén CRM-factuur = precies één Moneybird-factuur.

   - Idempotent: eerst de eigen koppeling (moneybird_id), dan zoeken in
     Moneybird op reference = factuurnummer. Bestaat die al, dan wordt de
     koppeling hersteld in plaats van een nieuwe factuur gemaakt.
   - Een lock-kolom (moneybird_sync_bezig) voorkomt dat twee gelijktijdige
     syncs (versturen + opslaan + cron) elk een factuur aanmaken.
   - Creditnota's gaan als creditfactuur, gekoppeld aan het origineel.
   - Concepten, vervallen en test-/demofacturen gaan nooit naar Moneybird.
   - De factuur wordt op 'verstuurd' gezet (handmatig — Moneybird mailt niet zelf).

   Moneybird-vorm: sales_invoice met reference = CRM-nummer (zie PR: de
   overstap naar external_sales_invoices is nog niet gedaan).
   ============================================================ */

export function moneybirdAan(): boolean {
  return !!(process.env.MONEYBIRD_API_TOKEN && process.env.MONEYBIRD_ADMIN_ID)
}

/** Waarom deze factuur niet naar Moneybird gaat, of null */
export function nietNaarMoneybird(f: any): string | null {
  if (!f) return 'Factuur niet gevonden'
  if (isTestFactuur(f, { naam: f.klant_naam, is_demo: f.klant_demo })) return 'Test-/demofactuur: gaat niet naar Moneybird'
  if (!f.factuurnummer || f.status === 'concept') return 'Concept: maak de factuur eerst definitief'
  if (f.status === 'vervallen') return 'Vervallen factuur: gaat niet naar Moneybird'
  return null
}

async function haalFactuur(factuurId: number) {
  const rows = await sql`
    SELECT f.*, k.naam AS klant_naam, k.email AS klant_email,
           k.telefoon AS klant_tel, k.type AS klant_type, k.is_demo AS klant_demo
    FROM facturen f JOIN klanten k ON k.id = f.klant_id
    WHERE f.id = ${factuurId}
  `
  return rows[0] ?? null
}

/** Koppeling vastleggen; alleen als er nog geen andere koppeling is (nooit overschrijven). */
async function koppel(factuurId: number, mb: any, hoe: string) {
  const r = await sql`
    UPDATE facturen SET moneybird_id = ${String(mb.id)}, moneybird_url = ${mb.url ?? null},
      moneybird_sync_fout = NULL, moneybird_sync_op = NOW()
    WHERE id = ${factuurId} AND moneybird_id IS NULL
    RETURNING id
  `
  if (r[0]) await logFactuur(factuurId, 'moneybird_sync', { nieuw: String(mb.id), reden: hoe })
}

export async function zorgVoorMoneybirdFactuur(factuurId: number): Promise<{ moneybirdId: string; betaalUrl: string | null }> {
  await ensureFactuurKolommen()
  const f = await haalFactuur(factuurId)
  const reden = nietNaarMoneybird(f)
  if (reden) throw new Error(reden)

  let mb: any
  if (f.moneybird_id) {
    mb = await mbHaalFactuur(f.moneybird_id)
  } else {
    // Lock: maar één sync tegelijk per factuur (verloopt na 2 minuten, bv. na een time-out)
    const claim = await sql`
      UPDATE facturen SET moneybird_sync_bezig = NOW()
      WHERE id = ${factuurId} AND moneybird_id IS NULL
        AND (moneybird_sync_bezig IS NULL OR moneybird_sync_bezig < NOW() - INTERVAL '2 minutes')
      RETURNING id
    `
    if (!claim[0]) {
      const nu = (await sql`SELECT moneybird_id FROM facturen WHERE id = ${factuurId}`)[0]
      if (nu?.moneybird_id) return zorgVoorMoneybirdFactuur(factuurId)
      throw new Error('Moneybird-sync loopt al voor deze factuur; probeer het zo opnieuw')
    }
    try {
      mb = await maakOfHerstel(f)
      await koppel(factuurId, mb, mb.__hersteld ? 'koppeling hersteld (gevonden op reference)' : 'aangemaakt')
    } finally {
      await sql`UPDATE facturen SET moneybird_sync_bezig = NULL WHERE id = ${factuurId}`
    }
  }

  // Concept in Moneybird telt niet mee in de boekhouding en heeft geen werkende betaallink
  if (mb?.state === 'draft') {
    mb = await mbVerstuurFactuur(String(mb.id)) ?? await mbHaalFactuur(String(mb.id))
  }
  await sql`UPDATE facturen SET moneybird_sync_fout = NULL, moneybird_sync_op = NOW() WHERE id = ${factuurId}`

  return { moneybirdId: String(mb.id), betaalUrl: mbBetaalUrl(mb) }
}

async function maakOfHerstel(f: any): Promise<any> {
  // 1. Bestaat hij al in Moneybird (bv. een eerdere sync die halverwege faalde)? Dan alleen koppelen.
  const bestaand = await mbZoekFactuurOpReferentie(f.factuurnummer, f.factuurdatum)
  if (bestaand) return Object.assign(bestaand, { __hersteld: true })

  const regels = Array.isArray(f.regels) ? f.regels : []
  const btw = Number(f.btw_pct ?? 21)

  // 2. Creditnota: creditfactuur van het origineel in Moneybird (gekoppeld), anders negatieve factuur
  if (f.soort === 'credit' && f.gecrediteerd_factuur_id) {
    let origMb: string | null = (await sql`SELECT moneybird_id FROM facturen WHERE id = ${f.gecrediteerd_factuur_id}`)[0]?.moneybird_id ?? null
    if (!origMb) {
      try { origMb = (await zorgVoorMoneybirdFactuur(Number(f.gecrediteerd_factuur_id))).moneybirdId } catch { origMb = null }
    }
    if (origMb) {
      const credit = await mbDupliceerAlsCreditfactuur(origMb).catch(err => {
        console.error('[moneybird creditfactuur dupliceren]', err)
        return null
      })
      if (credit?.id) {
        // Het CRM-nummer als reference, zodat een volgende sync hem terugvindt
        const bijgewerkt = await mbZetReferentie(String(credit.id), f.factuurnummer, f.notities ?? null).catch(() => null)
        return bijgewerkt?.id ? bijgewerkt : credit
      }
    }
  }

  // 3. Nieuwe verkoopfactuur (bij een creditnota met negatieve bedragen)
  const contact = await mbHaalOfMaakContact({
    id: f.klant_id, naam: f.klant_naam, email: f.klant_email, telefoon: f.klant_tel, type: f.klant_type,
  })
  return mbMaakFactuur({
    contactId: contact.id,
    factuurNummer: f.factuurnummer,
    factuurdatum: f.factuurdatum,
    betalingstermijn: f.betalingstermijn ?? 14,
    // De CRM rekent met één btw-percentage per factuur — Moneybird moet hetzelfde totaal tonen
    regels: regels.map((r: any) => ({
      omschrijving: r.omschrijving,
      aantal: Number(r.aantal),
      prijs: Number(r.prijs),
      btw,
    })),
    notities: f.notities,
  })
}

/**
 * Sync die nooit gooit: voor definitief maken, versturen en de cron. Een fout wordt bewaard
 * (moneybird_sync_fout), gelogd en gemeld bij de beheerder (max. één melding per factuur per dag).
 */
export async function syncNaarMoneybird(factuurId: number): Promise<{ synced: boolean; moneybird_id?: string; error?: string; overgeslagen?: string }> {
  if (!moneybirdAan()) return { synced: false, overgeslagen: 'Moneybird is niet gekoppeld' }
  try {
    await ensureFactuurKolommen()
    const f = await haalFactuur(factuurId)
    const reden = nietNaarMoneybird(f)
    if (reden) return { synced: false, overgeslagen: reden }
    const mb = await zorgVoorMoneybirdFactuur(factuurId)
    return { synced: true, moneybird_id: mb.moneybirdId }
  } catch (err) {
    const fout = err instanceof Error ? err.message : String(err)
    console.error('[moneybird sync]', factuurId, fout)
    // Een gelijktijdige sync loopt al: geen fout, die andere sync maakt hem af
    if (/loopt al/.test(fout)) return { synced: false, overgeslagen: fout }
    await sql`UPDATE facturen SET moneybird_sync_fout = ${fout.slice(0, 1000)}, moneybird_sync_op = NOW() WHERE id = ${factuurId}`.catch(() => {})
    await logFactuur(factuurId, 'moneybird_fout', { reden: fout })
    await meldSyncFout(factuurId, `Factuur niet in Moneybird`, `De factuur staat (nog) niet in Moneybird. Reden: ${fout}. De nachtelijke controle probeert het opnieuw.`)
    return { synced: false, error: fout }
  }
}

async function meldSyncFout(factuurId: number, titel: string, bericht: string) {
  try {
    const nr = (await sql`SELECT factuurnummer FROM facturen WHERE id = ${factuurId}`)[0]?.factuurnummer ?? `#${factuurId}`
    const link = `/facturen/${factuurId}`
    const al = await sql`
      SELECT 1 FROM admin_notifications
      WHERE type = 'moneybird_sync_fout' AND link = ${link} AND aangemaakt_op > NOW() - INTERVAL '1 day'
    `
    if (al[0]) return
    await meld({ type: 'moneybird_sync_fout', titel: `${titel}: ${nr}`, bericht, link, push: false })
  } catch { /* melding is bijzaak */ }
}

const bedragIncl = (f: any) => {
  const regels = Array.isArray(f.regels) ? f.regels : typeof f.regels === 'string' ? JSON.parse(f.regels) : []
  return Math.round(berekenTotalen(regels, 0, Number(f.btw_pct ?? 21)).inclBtw * 100) / 100
}

const ymd = (d: unknown) => {
  const dt = d ? new Date(d as string) : new Date()
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam' }).format(Number.isFinite(dt.getTime()) ? dt : new Date())
}

/**
 * Betaling (Tikkie, Rabo of handmatig) ook in Moneybird registreren. Idempotent via
 * moneybird_betaling_op; staat de factuur in Moneybird al op betaald, dan alleen markeren.
 * Faalt nooit naar buiten: een fout wordt gemeld en de cron probeert het opnieuw.
 */
export async function betalingNaarMoneybird(factuurId: number): Promise<string> {
  if (!moneybirdAan()) return 'moneybird uit'
  try {
    await ensureFactuurKolommen()
    let f = await haalFactuur(factuurId)
    if (!f || f.status !== 'betaald' || f.moneybird_betaling_op) return 'niets te doen'
    // Verrekend met een creditnota of door Moneybird zelf gemeld: geen geldbetaling te registreren
    if (f.betaald_via === 'creditnota' || f.betaald_via === 'moneybird' || f.soort === 'credit') {
      await sql`UPDATE facturen SET moneybird_betaling_op = NOW() WHERE id = ${factuurId} AND moneybird_betaling_op IS NULL`
      return 'geen betaling nodig'
    }
    if (nietNaarMoneybird(f)) return 'niet naar moneybird'
    if (!f.moneybird_id) {
      await zorgVoorMoneybirdFactuur(factuurId)
      f = await haalFactuur(factuurId)
    }
    const mb = await mbHaalFactuur(f.moneybird_id)
    if (mb?.state === 'paid') {
      await sql`UPDATE facturen SET moneybird_betaling_op = NOW() WHERE id = ${factuurId} AND moneybird_betaling_op IS NULL`
      return 'al betaald in moneybird'
    }
    const openstaand = Number(String(mb?.total_unpaid ?? '').replace(',', '.'))
    const crm = bedragIncl(f)
    const bedrag = Number.isFinite(openstaand) && openstaand > 0 ? openstaand : crm
    if (bedrag <= 0) return 'geen openstaand bedrag'
    const datum = ymd(f.betaald_op ?? f.tikkie_betaald_op ?? f.bijgewerkt_op)
    await mbMarkeerBetaald(String(f.moneybird_id), bedrag, datum)
    await sql`UPDATE facturen SET moneybird_betaling_op = NOW() WHERE id = ${factuurId}`
    await logFactuur(factuurId, 'moneybird_betaling', { nieuw: `${bedrag.toFixed(2)} op ${datum}`, reden: f.betaald_via ?? null })
    if (Math.abs(bedrag - crm) > 0.01) {
      await meldSyncFout(factuurId, 'Bedrag in Moneybird wijkt af',
        `In Moneybird stond € ${bedrag.toFixed(2)} open, in het CRM is de factuur € ${crm.toFixed(2)}. De betaling is voor het Moneybird-bedrag geregistreerd; controleer de factuur.`)
    }
    return `betaling geregistreerd (${bedrag.toFixed(2)})`
  } catch (err) {
    const fout = err instanceof Error ? err.message : String(err)
    console.error('[moneybird betaling]', factuurId, fout)
    await logFactuur(factuurId, 'moneybird_fout', { reden: `betaling: ${fout}` })
    await meldSyncFout(factuurId, 'Betaling niet in Moneybird', `De betaling staat in het CRM, maar niet in Moneybird. Reden: ${fout}. De nachtelijke controle probeert het opnieuw.`)
    return `fout: ${fout}`
  }
}
