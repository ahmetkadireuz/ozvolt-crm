// Melding "factuur betaald" (belletje + push), voor alle automatische bronnen:
// Rabo Smart Pay, Moneybird (webhook/vernieuwen) en Tikkie. Handmatig op betaald zetten
// door Ahmet zelf gaat hier niet langs en geeft dus geen push.
//
// Precies één push per factuur: facturen.betaald_gemeld_op wordt atomair gezet; alleen
// de aanroep die hem van NULL naar NOW() zet, stuurt de push. Ook bij herhaalde webhooks
// of als meerdere bronnen dezelfde betaling melden.
import { sql, berekenTotalen } from '@/lib/db'
import { werkProjectstatusBijVoorFactuur } from '@/lib/projectstatus'
import { meld, stuurPushMelding } from '@/lib/melding'

export type BetaalBron = 'iDEAL | Wero' | 'overschrijving' | 'Tikkie'

let _kolomOk = false
async function zorgVoorKolom() {
  if (_kolomOk) return
  await sql`ALTER TABLE facturen ADD COLUMN IF NOT EXISTS betaald_gemeld_op TIMESTAMPTZ`
  _kolomOk = true
}

const euro = (c: number) => `€ ${(c / 100).toFixed(2).replace('.', ',')}`

// Zelfde berekening als factuurBedragCenten in lib/tikkie (hier los, om een import-kringloop te voorkomen)
function bedragCenten(f: { regels?: any; btw_pct?: any }) {
  const regels = Array.isArray(f.regels) ? f.regels : typeof f.regels === 'string' ? JSON.parse(f.regels) : []
  return Math.round(berekenTotalen(regels, 0, Number(f.btw_pct ?? 21)).inclBtw * 100)
}

/**
 * @param crm  optioneel: titel/bericht/type voor het belletje in het CRM (de bestaande tekst
 *             van de bron). Zonder crm wordt alleen de push gestuurd.
 */
export async function meldFactuurBetaald(
  factuurId: number,
  via: BetaalBron,
  crm?: { type?: string; titel: string; bericht: string },
): Promise<void> {
  const link = `/facturen/${factuurId}`
  // Betaling (voorschot of eindfactuur) zet het project vooruit; los van de melding zelf
  await werkProjectstatusBijVoorFactuur(factuurId)
  try {
    await zorgVoorKolom()
    const r = await sql`
      UPDATE facturen SET betaald_gemeld_op = NOW()
      WHERE id = ${factuurId} AND betaald_gemeld_op IS NULL
      RETURNING id
    `
    const eerste = !!r[0]
    if (crm) {
      // Belletje: zoals voorheen per bron, push alleen bij de eerste melding van deze factuur
      await meld({ type: crm.type ?? 'offerte_akkoord', titel: crm.titel, bericht: crm.bericht, link, push: false })
    }
    if (!eerste) return

    const f = (await sql`
      SELECT f.id, f.factuurnummer, f.regels, f.btw_pct,
             COALESCE((to_jsonb(f) ->> 'is_demo')::boolean, false) AS factuur_demo,
             COALESCE((to_jsonb(k) ->> 'is_demo')::boolean, false) AS klant_demo,
             k.naam AS klant_naam
      FROM facturen f LEFT JOIN klanten k ON k.id = f.klant_id
      WHERE f.id = ${factuurId}
    `)[0]
    if (!f || f.factuur_demo || f.klant_demo) return

    const bericht = `${f.factuurnummer} · ${f.klant_naam ?? 'onbekende klant'} · ${euro(bedragCenten(f))} via ${via}`
    await stuurPushMelding({ titel: '💶 Factuur betaald', bericht, link, soort: 'betaling' })
  } catch (err) {
    console.error('[melding factuur betaald]', factuurId, err)
  }
}
