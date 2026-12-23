import { randomBytes } from 'crypto'
import { sql } from '@/lib/db'
import { betaalProvider } from '@/lib/betalen'
import { ensureFactuurKolommen } from '@/lib/facturen'
import { factuurBedragCenten } from '@/lib/tikkie'
import { meld } from '@/lib/melding'
import { meldFactuurBetaald } from '@/lib/betaal-melding'
import { naBetaling } from '@/lib/factuur-definitief'
import {
  raboAan, raboOmgeving, maakRaboOrder, haalRaboOrder, handtekeningKlopt,
  type RaboOrderResultaat,
} from '@/lib/rabo-smartpay'

/* ============================================================
   Eén eigen betaallink per factuur (/betalen/<token>) met
   betaalpogingen bij Rabo Smart Pay.

   - De link is vast; pas bij "Betalen" maakt de server een Rabo-order
     voor het bedrag dat OP DAT MOMENT op de factuur staat.
   - Max. één actieve poging per factuur (partiële unieke index);
     een dubbelklik hergebruikt de lopende checkout.
   - Factuur pas op betaald bij COMPLETED + betaald bedrag = bedrag van
     de poging = huidig factuurbedrag. Anders een melding voor de beheerder.
   - Verwerking idempotent in één SQL-statement (= één transactie).
   - Na "betaald" gaat de betaling ook naar Moneybird (naBetaling → betaling registreren).
   ============================================================ */

export const SITE = (process.env.SITE_URL ?? 'https://portaal.ozvoltelektro.nl').replace(/\/$/, '')

/** Een lopende checkout hergebruiken we zo lang (daarna eerst de status bij Rabo nagaan) */
const HERGEBRUIK_MINUTEN = 30

const ACTIEF = ['aangemaakt', 'open'] as const

let _ensured = false

export async function ensureBetaalpogingen(): Promise<void> {
  if (_ensured) return
  await ensureFactuurKolommen()
  await sql`ALTER TABLE facturen ADD COLUMN IF NOT EXISTS betaal_token VARCHAR(64)`
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS ux_facturen_betaal_token ON facturen(betaal_token) WHERE betaal_token IS NOT NULL`
  await sql`
    CREATE TABLE IF NOT EXISTS betaalpogingen (
      id                SERIAL PRIMARY KEY,
      factuur_id        INTEGER NOT NULL REFERENCES facturen(id) ON DELETE CASCADE,
      provider          VARCHAR(20) NOT NULL,
      merchant_order_id VARCHAR(40) NOT NULL UNIQUE,
      provider_order_id VARCHAR(80),
      redirect_url      TEXT,
      bedrag_centen     INTEGER NOT NULL,
      status            VARCHAR(20) NOT NULL DEFAULT 'aangemaakt',
      fout              TEXT,
      aangemaakt_op     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      afgerond_op       TIMESTAMPTZ,
      ruwe_status       JSONB
    )
  `
  // status: aangemaakt | open | betaald | geannuleerd | verlopen | mislukt | afwijkend | vervangen
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS ux_betaalpogingen_actief ON betaalpogingen(factuur_id) WHERE status IN ('aangemaakt', 'open')`
  await sql`CREATE INDEX IF NOT EXISTS idx_betaalpogingen_factuur ON betaalpogingen(factuur_id)`
  _ensured = true
}

/** Willekeurig, niet te raden token voor de publieke betaallink van één factuur */
export async function zorgVoorBetaalToken(factuurId: number): Promise<string> {
  await ensureBetaalpogingen()
  const bestaand = (await sql`SELECT betaal_token FROM facturen WHERE id = ${factuurId}`)[0]
  if (bestaand?.betaal_token) return bestaand.betaal_token
  const token = randomBytes(24).toString('base64url')
  const rows = await sql`
    UPDATE facturen SET betaal_token = ${token} WHERE id = ${factuurId} AND betaal_token IS NULL RETURNING betaal_token
  `
  if (rows[0]) return rows[0].betaal_token
  return (await sql`SELECT betaal_token FROM facturen WHERE id = ${factuurId}`)[0].betaal_token
}

export function betaalUrlVoorToken(token: string) {
  return `${SITE}/betalen/${token}`
}

/** Oude 50/50 (twee termijnen op één factuur): niet online te betalen */
const oudeStijl5050 = (f: any) => !!f?.betaling_50_50 && (f?.soort ?? 'normaal') === 'normaal'

/** Waarom deze factuur (nu) niet online te betalen is, of null */
export function nietTeBetalen(f: any): string | null {
  if (!f) return 'Factuur niet gevonden'
  if (f.status === 'concept' || !f.factuurnummer) return 'Deze factuur is nog niet verstuurd'
  if (f.status === 'vervallen') return 'Deze factuur is vervallen'
  if (f.soort === 'credit') return 'Dit is een creditnota; er hoeft niets betaald te worden'
  if (f.status === 'betaald') return 'Deze factuur is al betaald'
  if (oudeStijl5050(f)) return 'Deze factuur kan alleen per overschrijving betaald worden'
  if (factuurBedragCenten(f) <= 0) return 'Er hoeft niets betaald te worden'
  if (f.is_demo && raboOmgeving() === 'productie') return 'Dit is een demo-factuur; online betalen is uitgeschakeld'
  if (!raboAan()) return 'Online betalen is tijdelijk niet beschikbaar'
  return null
}

/** De publieke betaallink voor een openstaande factuur (provider rabo), of null */
export async function raboBetaalLink(f: any): Promise<string | null> {
  if (betaalProvider() !== 'rabo' || nietTeBetalen(f)) return null
  return betaalUrlVoorToken(f.betaal_token || await zorgVoorBetaalToken(Number(f.id)))
}

/* ── Pogingen ──────────────────────────────────────────────────────────── */

const nieuwOrderId = (factuurId: number) =>
  `OZ${factuurId}X${randomBytes(6).toString('hex').toUpperCase()}`.slice(0, 24)

/**
 * "Betalen"-knop: geeft de Rabo-checkout-URL. Hergebruikt een lopende poging voor hetzelfde
 * bedrag; maakt anders een nieuwe Rabo-order voor het actuele factuurbedrag.
 */
export async function startBetaling(token: string): Promise<{ redirectUrl: string } | { fout: string }> {
  await ensureBetaalpogingen()
  const f = (await sql`SELECT * FROM facturen WHERE betaal_token = ${token}`)[0]
  const reden = nietTeBetalen(f)
  if (reden) return { fout: reden }
  const bedrag = factuurBedragCenten(f)

  for (let ronde = 0; ronde < 3; ronde++) {
    const actief = (await sql`
      SELECT * FROM betaalpogingen WHERE factuur_id = ${f.id} AND status IN ('aangemaakt', 'open') ORDER BY id DESC LIMIT 1
    `)[0]

    if (actief) {
      const leeftijdMin = (Date.now() - new Date(actief.aangemaakt_op).getTime()) / 60_000
      if (Number(actief.bedrag_centen) === bedrag && actief.redirect_url && leeftijdMin < HERGEBRUIK_MINUTEN) {
        return { redirectUrl: actief.redirect_url }
      }
      if (actief.status === 'aangemaakt' && !actief.redirect_url && leeftijdMin < 1) {
        return { fout: 'De betaling wordt al gestart. Probeer het over een paar seconden opnieuw.' }
      }
      // Ouder of ander bedrag: eerst bij Rabo nagaan of hij inmiddels is afgerond
      if (actief.provider_order_id) {
        await controleerPoging(actief.id).catch(err => console.error('[rabo poging controle]', err instanceof Error ? err.message : err))
        const na = (await sql`SELECT status FROM betaalpogingen WHERE id = ${actief.id}`)[0]
        const fNa = (await sql`SELECT status FROM facturen WHERE id = ${f.id}`)[0]
        if (fNa?.status === 'betaald') return { fout: 'Deze factuur is al betaald' }
        if (na?.status === 'betaald' || na?.status === 'afwijkend') return { fout: 'Er is al een betaling ontvangen; deze wordt gecontroleerd' }
      }
      // Nog niet afgerond maar verouderd (of verkeerd bedrag): niet meer hergebruiken.
      // Wordt hij toch nog betaald, dan verwerkt de webhook hem (met melding als het bedrag afwijkt).
      await sql`
        UPDATE betaalpogingen SET status = 'vervangen'
        WHERE id = ${actief.id} AND status IN ('aangemaakt', 'open')
      `
    }

    const orderId = nieuwOrderId(f.id)
    let poging: any
    try {
      poging = (await sql`
        INSERT INTO betaalpogingen (factuur_id, provider, merchant_order_id, bedrag_centen, status)
        VALUES (${f.id}, 'rabo', ${orderId}, ${bedrag}, 'aangemaakt')
        RETURNING id
      `)[0]
    } catch (err: any) {
      if (err?.code === '23505') continue // gelijktijdige klik: opnieuw kijken naar de actieve poging
      throw err
    }

    const omschrijving =
      f.soort === 'voorschot' ? `Voorschot ${f.factuurnummer}` :
      f.soort === 'eind' ? `Eindfactuur ${f.factuurnummer}` :
      `Factuur ${f.factuurnummer}`
    try {
      const order = await maakRaboOrder({
        merchantOrderId: orderId,
        omschrijving,
        bedragCenten: bedrag,
        returnUrl: betaalUrlVoorToken(token),
      })
      await sql`
        UPDATE betaalpogingen SET provider_order_id = ${order.omnikassaOrderId || null}, redirect_url = ${order.redirectUrl}, status = 'open'
        WHERE id = ${poging.id}
      `
      return { redirectUrl: order.redirectUrl }
    } catch (err) {
      const melding = err instanceof Error ? err.message : String(err)
      await sql`UPDATE betaalpogingen SET status = 'mislukt', fout = ${melding.slice(0, 500)}, afgerond_op = NOW() WHERE id = ${poging.id}`
      console.error('[rabo order]', f.factuurnummer, melding)
      await meldBeheerder('rabo_fout', `Rabo-betaling niet gestart: ${f.factuurnummer}`, `De klant kon niet online betalen: ${melding}`, f.id, true,
        { titel: '⚠️ Betaling mislukt', bericht: `${await factuurKort(f.id)} · de klant kon niet online betalen` })
      return { fout: 'Online betalen lukt nu even niet. Probeer het later opnieuw of maak het bedrag over.' }
    }
  }
  return { fout: 'De betaling wordt al gestart. Probeer het over een paar seconden opnieuw.' }
}

/* ── Uitkomst verwerken ───────────────────────────────────────────────── */

const euro = (c: number) => `€ ${(c / 100).toFixed(2).replace('.', ',')}`

// Betaalprobleem: belletje + push (niet vaker dan het belletje; eenPerDag blijft gelden). Nooit bij demo.
async function meldBeheerder(type: string, titel: string, bericht: string, factuurId: number, eenPerDag = false,
  push?: { titel: string; bericht: string }) {
  try {
    if (eenPerDag) {
      const al = await sql`
        SELECT 1 FROM admin_notifications WHERE type = ${type} AND link = ${`/facturen/${factuurId}`} AND aangemaakt_op > NOW() - INTERVAL '1 day'
      `
      if (al[0]) return
    }
    let demo = false
    if (push) {
      const d = await sql`
        SELECT COALESCE((to_jsonb(f) ->> 'is_demo')::boolean, false) OR COALESCE((to_jsonb(k) ->> 'is_demo')::boolean, false) AS demo
        FROM facturen f LEFT JOIN klanten k ON k.id = f.klant_id WHERE f.id = ${factuurId}
      `
      demo = !!d[0]?.demo
    }
    await meld({
      type, titel, bericht, link: `/facturen/${factuurId}`,
      push: push && !demo ? 'betaalprobleem' : false,
      pushTitel: push?.titel, pushBericht: push?.bericht,
    })
  } catch { /* melding is bijzaak */ }
}

async function factuurKort(factuurId: number): Promise<string> {
  try {
    const r = await sql`SELECT f.factuurnummer, k.naam FROM facturen f LEFT JOIN klanten k ON k.id = f.klant_id WHERE f.id = ${factuurId}`
    return r[0] ? `${r[0].factuurnummer} · ${r[0].naam ?? 'onbekende klant'}` : `factuur ${factuurId}`
  } catch { return `factuur ${factuurId}` }
}

const STATUS_NAAR: Record<string, string> = {
  CANCELLED: 'geannuleerd',
  EXPIRED: 'verlopen',
  FAILURE: 'mislukt',
  FAILED: 'mislukt',
}

/**
 * Verwerkt één uitkomst (uit de webhook of het vangnet) idempotent.
 * `betaaldCenten` alleen bij COMPLETED. `ruw` wordt bewaard (bevat geen klantgegevens van ons).
 */
export async function verwerkUitkomst(p: {
  merchantOrderId: string
  status: string
  betaaldCenten: number | null
  valuta: string | null
  ruw: unknown
}): Promise<string> {
  await ensureBetaalpogingen()
  const poging = (await sql`SELECT * FROM betaalpogingen WHERE merchant_order_id = ${p.merchantOrderId}`)[0]
  if (!poging) return `onbekende order ${p.merchantOrderId}`
  const ruw = JSON.stringify(p.ruw ?? null)
  const status = String(p.status ?? '').toUpperCase()

  if (status === 'COMPLETED') {
    const f = (await sql`SELECT * FROM facturen WHERE id = ${poging.factuur_id}`)[0]
    const huidig = f ? factuurBedragCenten(f) : -1
    const klopt = p.valuta === 'EUR' && p.betaaldCenten === Number(poging.bedrag_centen) && Number(poging.bedrag_centen) === huidig

    if (klopt) {
      // Eén statement = één transactie: poging én factuur, alleen als de poging nog niet verwerkt was
      const r = await sql`
        WITH p AS (
          UPDATE betaalpogingen SET status = 'betaald', afgerond_op = NOW(), ruwe_status = ${ruw}::jsonb
          WHERE id = ${poging.id} AND status NOT IN ('betaald', 'afwijkend')
          RETURNING factuur_id
        ), f AS (
          UPDATE facturen SET status = 'betaald', bijgewerkt_op = NOW()
          WHERE id IN (SELECT factuur_id FROM p) AND status <> 'betaald'
          RETURNING id, factuurnummer
        )
        SELECT (SELECT COUNT(*)::int FROM p) AS poging, (SELECT factuurnummer FROM f LIMIT 1) AS factuurnummer
      `
      if (r[0]?.factuurnummer) {
        await naBetaling(Number(poging.factuur_id), 'rabo')
        await meldFactuurBetaald(Number(poging.factuur_id), 'iDEAL | Wero', {
          titel: 'Factuur betaald via iDEAL | Wero',
          bericht: `Factuur ${r[0].factuurnummer} is betaald via Rabo Smart Pay (${euro(Number(poging.bedrag_centen))}) en bijgewerkt in het CRM.`,
        })
        return `betaald: ${r[0].factuurnummer}`
      }
      return r[0]?.poging ? `poging betaald (factuur stond al op betaald)` : 'al verwerkt'
    }

    // Wel geld ontvangen, maar het bedrag klopt niet (meer): nooit stil op betaald
    const r = await sql`
      UPDATE betaalpogingen SET status = 'afwijkend', afgerond_op = NOW(), ruwe_status = ${ruw}::jsonb
      WHERE id = ${poging.id} AND status NOT IN ('betaald', 'afwijkend')
      RETURNING id
    `
    if (r[0]) {
      await meldBeheerder('rabo_afwijkend', `Betaling wijkt af: ${f?.factuurnummer ?? `factuur ${poging.factuur_id}`}`,
        `Via Rabo Smart Pay is ${p.betaaldCenten != null ? euro(p.betaaldCenten) : 'een onbekend bedrag'}${p.valuta && p.valuta !== 'EUR' ? ` (${p.valuta})` : ''} betaald voor deze poging van ${euro(Number(poging.bedrag_centen))}, maar de factuur staat nu op ${huidig >= 0 ? euro(huidig) : 'onbekend'}. De factuur is NIET automatisch op betaald gezet: controleer de betaling en zet hem zelf op betaald of betaal het verschil terug.`,
        poging.factuur_id, false,
        { titel: '⚠️ Betaling wijkt af', bericht: `${await factuurKort(poging.factuur_id)} · ${p.betaaldCenten != null ? euro(p.betaaldCenten) : 'onbekend bedrag'} betaald, factuur staat op ${huidig >= 0 ? euro(huidig) : 'onbekend'}. Niet op betaald gezet.` })
    }
    return `afwijkend: poging ${poging.id}`
  }

  const nieuw = STATUS_NAAR[status]
  if (nieuw) {
    await sql`
      UPDATE betaalpogingen SET status = ${nieuw}, afgerond_op = NOW(), ruwe_status = ${ruw}::jsonb
      WHERE id = ${poging.id} AND status IN ('aangemaakt', 'open', 'vervangen')
    `
    return `${nieuw}: poging ${poging.id}`
  }
  // IN_PROGRESS e.d.: alleen de ruwe status bijwerken
  await sql`UPDATE betaalpogingen SET ruwe_status = ${ruw}::jsonb WHERE id = ${poging.id} AND status IN ('aangemaakt', 'open')`
  return `ongewijzigd (${status || 'onbekend'}): poging ${poging.id}`
}

/** Webhookresultaat (handtekening al gecontroleerd) */
export async function verwerkOrderResultaat(r: RaboOrderResultaat): Promise<string> {
  return verwerkUitkomst({
    merchantOrderId: String(r.merchantOrderId ?? ''),
    status: r.orderStatus,
    betaaldCenten: r.paidAmount ? Number(r.paidAmount.amount) : null,
    valuta: r.paidAmount?.currency ?? null,
    ruw: r,
  })
}

/** Vangnet: status van één poging bij Rabo opvragen en verwerken */
export async function controleerPoging(pogingId: number): Promise<string> {
  await ensureBetaalpogingen()
  const poging = (await sql`SELECT * FROM betaalpogingen WHERE id = ${pogingId}`)[0]
  if (!poging?.provider_order_id) return 'geen order'
  const o = await haalRaboOrder(poging.provider_order_id)
  if (o.merchantOrderId && o.merchantOrderId !== poging.merchant_order_id) return 'order-ID komt niet overeen'
  const status = o.status.toUpperCase()
  let betaald: number | null = null
  let valuta: string | null = null
  if (status === 'COMPLETED') {
    const gelukt = o.transactions.filter((t: any) => String(t?.status ?? '').toUpperCase() === 'SUCCESS')
    if (gelukt.length > 0) {
      betaald = gelukt.reduce((s: number, t: any) => s + Number(t?.amount?.amount ?? 0), 0)
      valuta = gelukt.every((t: any) => t?.amount?.currency === 'EUR') ? 'EUR' : String(gelukt[0]?.amount?.currency ?? '')
    } else if (o.totalAmount) {
      betaald = Number(o.totalAmount.amount)
      valuta = o.totalAmount.currency
    }
  }
  return verwerkUitkomst({ merchantOrderId: poging.merchant_order_id, status, betaaldCenten: betaald, valuta, ruw: { bron: 'vangnet', ...o } })
}

/**
 * Klant komt terug op de returnUrl (?order_id=&status=&signature=). De parameters zijn alleen een
 * hint: klopt de handtekening en is er een lopende poging, dan vragen we de status zelf bij Rabo op.
 */
export async function verwerkTerugkeer(token: string, q: { order_id?: string; status?: string; signature?: string }): Promise<void> {
  if (!q.order_id || !q.status || !q.signature) return
  if (!handtekeningKlopt([q.order_id, q.status], q.signature)) return
  await ensureBetaalpogingen()
  const poging = (await sql`
    SELECT p.id FROM betaalpogingen p JOIN facturen f ON f.id = p.factuur_id
    WHERE f.betaal_token = ${token} AND p.merchant_order_id = ${q.order_id} AND p.status IN ('aangemaakt', 'open', 'vervangen')
  `)[0]
  if (!poging) return
  await controleerPoging(poging.id).catch(err => console.error('[rabo terugkeer]', err instanceof Error ? err.message : err))
}

/** Cron-vangnet: pogingen zonder uitkomst die ouder zijn dan 15 minuten (max. 2 dagen) */
export async function controleerOpenPogingen(max = 30): Promise<string[]> {
  if (!raboAan()) return []
  await ensureBetaalpogingen()
  const open = await sql`
    SELECT id, merchant_order_id FROM betaalpogingen
    WHERE provider = 'rabo' AND status IN ('open', 'vervangen') AND afgerond_op IS NULL AND provider_order_id IS NOT NULL
      AND aangemaakt_op < NOW() - INTERVAL '15 minutes' AND aangemaakt_op > NOW() - INTERVAL '2 days'
    ORDER BY aangemaakt_op LIMIT ${max}
  `
  const uit: string[] = []
  for (const p of open) {
    try {
      uit.push(`rabo ${p.merchant_order_id}: ${await controleerPoging(p.id)}`)
    } catch (err) {
      console.error('[rabo cron]', p.merchant_order_id, err instanceof Error ? err.message : err)
    }
  }
  // Ouder dan 2 dagen zonder uitkomst: afsluiten als verlopen
  await sql`
    UPDATE betaalpogingen SET status = 'verlopen', afgerond_op = NOW()
    WHERE provider = 'rabo' AND status IN ('aangemaakt', 'open') AND aangemaakt_op < NOW() - INTERVAL '2 days'
  `
  return uit
}

/** Status voor de betaalpagina: is er een betaling in behandeling of een afwijkende betaling? */
export async function pogingStatusVoorFactuur(factuurId: number): Promise<'geen' | 'open' | 'controle'> {
  await ensureBetaalpogingen()
  const r = (await sql`
    SELECT status FROM betaalpogingen WHERE factuur_id = ${factuurId} ORDER BY id DESC LIMIT 1
  `)[0]
  if (!r) return 'geen'
  if (r.status === 'afwijkend') return 'controle'
  if (r.status === 'open') return 'open'
  return 'geen'
}
