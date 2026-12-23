import { sql, berekenTotalen } from '@/lib/db'
import {
  ensureFactuurKolommen, kenFactuurnummerToe, logFactuur, werkSplitsingNummersBij, leesBetaaltermijnen,
} from '@/lib/facturen'
import { syncNaarMoneybird, betalingNaarMoneybird } from '@/lib/moneybird-sync'

/* ============================================================
   Definitief maken: het ene moment waarop een factuur een nummer
   krijgt, open komt te staan en naar Moneybird gaat.

   Keuzes van Ahmet:
   a. Alleen bij versturen, een handmatige statuswijziging uit concept,
      een betaallink (Rabo/Tikkie) en de knop "Definitief maken".
      Opslaan van een concept (ook met een bedrag) laat hem concept.
   b. 50/50: de eindfactuur gaat NIET mee met de voorschotfactuur. Hij
      blijft concept tot "Eindfactuur versturen" (bij oplevering) en
      krijgt dan de termijn betaaltermijn_eindfactuur (standaard 7).
   c. Factuurdatum = de dag van definitief maken (NL-tijd), in hetzelfde
      statement als het nummer (kenFactuurnummerToe). Al definitieve
      facturen houden hun datum.

   Idempotent: een factuur die al een nummer heeft, houdt dat nummer.
   Een Moneybird-fout blokkeert nooit (wordt bewaard en gemeld; de
   nachtelijke cron probeert het opnieuw).
   ============================================================ */

export type DefinitiefResultaat = {
  factuurnummer: string
  /** Altijd leeg sinds keuze b (de eindfactuur gaat niet meer automatisch mee); blijft voor de API-vorm */
  meegeopend: number[]
  moneybird: { synced: boolean; moneybird_id?: string; error?: string; overgeslagen?: string }
}

export function bedragInclBtw(f: { regels?: any; btw_pct?: any }): number {
  const regels = Array.isArray(f.regels) ? f.regels : typeof f.regels === 'string' ? JSON.parse(f.regels) : []
  return berekenTotalen(regels, 0, Number(f.btw_pct ?? 21)).inclBtw
}

/**
 * @param status  de status na definitief maken (standaard 'verstuurd'; een al definitieve factuur
 *                houdt zijn status tenzij hier iets anders wordt meegegeven). 'concept' = alleen het
 *                nummer en de datum vastleggen (bv. vlak voor het mailen; de status volgt na een gelukte mail).
 * @param sync    false = (nog) niet naar Moneybird (bv. als de aanroeper dat zelf direct doet)
 */
export async function maakDefinitief(
  factuurId: number,
  opts: { status?: 'concept' | 'verstuurd' | 'te_laat' | 'betaald'; sync?: boolean; reden?: string } = {},
): Promise<DefinitiefResultaat> {
  await ensureFactuurKolommen()
  const f = (await sql`SELECT id, status, soort, factuurnummer FROM facturen WHERE id = ${factuurId}`)[0]
  if (!f) throw new Error('Factuur niet gevonden')
  if (f.status === 'vervallen') throw new Error('Deze factuur is vervallen en kan niet meer definitief worden')

  // 0. Eindfactuur (50/50) die nu pas definitief wordt: termijn = instelling voor de eindfactuur (standaard 7)
  if (f.soort === 'eind' && f.status === 'concept') {
    const { eind } = await leesBetaaltermijnen()
    await sql`UPDATE facturen SET betalingstermijn = ${eind} WHERE id = ${factuurId} AND status = 'concept' AND moneybird_id IS NULL`
  }
  // Nummer van de voorschotfactuur alvast in de aftrekregel (zolang deze factuur nog concept is)
  await werkSplitsingNummersBij(factuurId)

  // 1. Nummer + factuurdatum vandaag (NL), atomisch uit de reeks, of TEST-<id>
  const factuurnummer = await kenFactuurnummerToe(factuurId)

  // 2. Status: concept → verstuurd (of de gevraagde status). Een concept dat al een (oud) nummer had,
  //    krijgt hier de factuurdatum van vandaag; een al definitieve factuur houdt zijn datum.
  const doel = opts.status ?? (f.status === 'concept' ? 'verstuurd' : f.status)
  if (doel !== f.status) {
    const r = await sql`
      UPDATE facturen SET status = ${doel},
        factuurdatum = CASE WHEN status = 'concept' THEN (NOW() AT TIME ZONE 'Europe/Amsterdam')::date ELSE factuurdatum END,
        bijgewerkt_op = NOW()
      WHERE id = ${factuurId} AND status = ${f.status}
      RETURNING id
    `
    if (r[0]) await logFactuur(factuurId, 'status', { oud: f.status, nieuw: doel, reden: opts.reden ?? null })
  } else if (doel === 'concept') {
    // Alleen nummer vastleggen (vlak voor het mailen): ook een concept met een oud nummer krijgt de datum van vandaag
    await sql`UPDATE facturen SET factuurdatum = (NOW() AT TIME ZONE 'Europe/Amsterdam')::date WHERE id = ${factuurId} AND status = 'concept'`
  }

  // 3. 50/50: alleen de nummers in de regelteksten van de andere helft (die blijft zoals hij is)
  await werkSplitsingNummersBij(factuurId)

  // 4. Moneybird (nooit blokkerend; een concept gaat er nooit heen)
  let moneybird: DefinitiefResultaat['moneybird'] = { synced: false, overgeslagen: 'niet gevraagd' }
  if (opts.sync !== false && doel !== 'concept') moneybird = await syncNaarMoneybird(factuurId)
  return { factuurnummer, meegeopend: [], moneybird }
}

export type BetaalVia = 'tikkie' | 'rabo' | 'handmatig' | 'moneybird' | 'terugbetaald'

/**
 * Na "betaald" (Tikkie, Rabo, handmatig): betaalmoment vastleggen en de betaling naar Moneybird.
 * Bij 'moneybird' kwam de betaling juist uit Moneybird: dan niets terugsturen.
 * Faalt nooit naar buiten.
 */
export async function naBetaling(factuurId: number, via: BetaalVia, datum?: Date | string | null): Promise<string> {
  try {
    await ensureFactuurKolommen()
    const r = await sql`
      UPDATE facturen SET betaald_via = COALESCE(betaald_via, ${via}),
        betaald_op = COALESCE(betaald_op, ${datum ? new Date(datum as any).toISOString() : null}::timestamptz, NOW()),
        moneybird_betaling_op = CASE WHEN ${via === 'moneybird'}::boolean THEN COALESCE(moneybird_betaling_op, NOW()) ELSE moneybird_betaling_op END
      WHERE id = ${factuurId} AND status = 'betaald'
      RETURNING id
    `
    if (!r[0]) return 'niet betaald'
    await logFactuur(factuurId, 'betaald', { nieuw: via })
    if (via === 'moneybird') return 'betaling kwam uit moneybird'
    return await betalingNaarMoneybird(factuurId)
  } catch (err) {
    console.error('[na betaling]', factuurId, err)
    return 'fout'
  }
}
