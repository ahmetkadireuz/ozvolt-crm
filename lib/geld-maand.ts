import { sql, berekenTotalen } from '@/lib/db'
import { factuurCijfers } from '@/lib/factuur-cijfers'
import { gefactureerdInMaand, huidigeMaandNL, maandBereik, parseRegels, rond2, type Maand } from '@/lib/omzet'
import { vandaagSleutel } from '@/lib/tijd'

/* ============================================================
   Geld deze maand (kaart op Vandaag, alleen voor de eigenaar).

   - Gefactureerd: lib/omzet.ts, dezelfde definitie als /fiscaal
     (kwartaalcontrole) en /api/bot/fiscaal. Ex btw, op factuurdatum.
   - Ontvangen: betaalde facturen op betaald_op (NL-maand), incl. btw.
     Terugbetaalde creditnota's tellen negatief. Facturen zonder betaald_op
     (van vóór die kolom) tellen niet mee: we schatten niets.
   - Openstaand en te laat: lib/factuur-cijfers.ts (zelfde als Facturen).
   - Offertes wachten op akkoord: status 'gestuurd', niet geaccepteerd en
     niet verlopen (geldig_tot leeg of vandaag/later), incl. btw.
   - Marge: bewust weggelaten. Inkoopprijzen staan alleen op offerteregels uit
     de productlijst (niet op elke regel, niet op uren) en de nacalculatie per
     project heeft geen maand; een maandmarge zou een schatting zijn.
   ============================================================ */

export type GeldMaand = {
  maand: Maand
  gefactureerd: { bedrag: number; aantal: number; vorigeMaand: number; verschil: number }
  ontvangen: { bedrag: number; aantal: number }
  openstaand: { bedrag: number; aantal: number }
  teLaat: { bedrag: number; aantal: number }
  offertes: { bedrag: number; aantal: number }
}

export async function geldDezeMaand(nu: Date = new Date()): Promise<GeldMaand> {
  const maand = huidigeMaandNL(nu)
  const vorige = maandBereik(maand.jaar, maand.maand - 1)
  const vandaag = vandaagSleutel(nu)

  const [deze, vorig, ontvangenRows, fc, offerteRows] = await Promise.all([
    gefactureerdInMaand(maand),
    gefactureerdInMaand(vorige),
    sql`
      SELECT f.regels, f.btw_pct
      FROM facturen f JOIN klanten k ON k.id = f.klant_id
      WHERE f.status = 'betaald' AND f.betaald_op IS NOT NULL
        AND (f.betaald_op AT TIME ZONE 'Europe/Amsterdam')::date >= ${maand.van}::date
        AND (f.betaald_op AT TIME ZONE 'Europe/Amsterdam')::date < ${maand.tot}::date
        AND NOT COALESCE(f.is_demo, FALSE) AND NOT COALESCE(k.is_demo, FALSE)
        AND (f.factuurnummer IS NULL OR f.factuurnummer !~ '^(TEST|DEMO)-')
    `,
    factuurCijfers(),
    sql`
      SELECT o.regels, o.korting_pct, o.btw_pct
      FROM offertes o JOIN klanten k ON k.id = o.klant_id
      WHERE o.status = 'gestuurd' AND o.accepted_at IS NULL
        AND (o.geldig_tot IS NULL OR o.geldig_tot >= ${vandaag}::date)
        AND NOT COALESCE(o.is_demo, FALSE) AND NOT COALESCE(k.is_demo, FALSE)
    `,
  ])

  let ontvangen = 0
  for (const f of ontvangenRows as any[]) ontvangen += berekenTotalen(parseRegels(f.regels), 0, Number(f.btw_pct ?? 21)).inclBtw
  let offertes = 0
  for (const o of offerteRows as any[]) {
    // korting_pct is in dit CRM een bedrag (zoals overal waar berekenTotalen een offerte rekent)
    offertes += berekenTotalen(parseRegels(o.regels), Number(o.korting_pct ?? 0), Number(o.btw_pct ?? 21)).inclBtw
  }

  return {
    maand,
    gefactureerd: {
      bedrag: deze.omzet, aantal: deze.aantal, vorigeMaand: vorig.omzet, verschil: rond2(deze.omzet - vorig.omzet),
    },
    ontvangen: { bedrag: rond2(ontvangen), aantal: ontvangenRows.length },
    openstaand: { bedrag: rond2(fc.open.bedrag), aantal: fc.open.aantal },
    teLaat: { bedrag: rond2(fc.teLaat.bedrag), aantal: fc.teLaat.aantal },
    offertes: { bedrag: rond2(offertes), aantal: offerteRows.length },
  }
}
