import { sql, berekenTotalen } from '@/lib/db'
import {
  ensureFactuurKolommen, kenFactuurnummerToe, logFactuur, zetEindfactuurMeeOpen,
} from '@/lib/facturen'
import { syncNaarMoneybird, betalingNaarMoneybird } from '@/lib/moneybird-sync'

/* ============================================================
   Definitief maken: het ene moment waarop een factuur een nummer
   krijgt, open komt te staan en naar Moneybird gaat.

   Aangeroepen bij versturen, opslaan met een bedrag, een handmatige
   statuswijziging en de betaallink vanuit een offerte. Idempotent:
   een factuur die al een nummer heeft, houdt dat nummer.
   Een Moneybird-fout blokkeert nooit (wordt bewaard en gemeld; de
   nachtelijke cron probeert het opnieuw).
   ============================================================ */

export type DefinitiefResultaat = {
  factuurnummer: string
  /** Eindfactuur (50/50) die meegaat naar definitief */
  meegeopend: number[]
  moneybird: { synced: boolean; moneybird_id?: string; error?: string; overgeslagen?: string }
}

export function bedragInclBtw(f: { regels?: any; btw_pct?: any }): number {
  const regels = Array.isArray(f.regels) ? f.regels : typeof f.regels === 'string' ? JSON.parse(f.regels) : []
  return berekenTotalen(regels, 0, Number(f.btw_pct ?? 21)).inclBtw
}

/**
 * @param status  de status na definitief maken (standaard 'verstuurd'; een al definitieve factuur
 *                houdt zijn status tenzij hier iets anders wordt meegegeven)
 * @param sync    false = (nog) niet naar Moneybird (bv. als de aanroeper dat zelf direct doet)
 */
export async function maakDefinitief(
  factuurId: number,
  opts: { status?: 'verstuurd' | 'te_laat' | 'betaald'; sync?: boolean; reden?: string } = {},
): Promise<DefinitiefResultaat> {
  await ensureFactuurKolommen()
  const f = (await sql`SELECT id, status, soort, factuurnummer FROM facturen WHERE id = ${factuurId}`)[0]
  if (!f) throw new Error('Factuur niet gevonden')
  if (f.status === 'vervallen') throw new Error('Deze factuur is vervallen en kan niet meer definitief worden')

  // 1. Nummer (atomisch uit de reeks, of TEST-<id>)
  const factuurnummer = await kenFactuurnummerToe(factuurId)

  // 2. Status: concept → verstuurd (of de gevraagde status)
  const doel = opts.status ?? (f.status === 'concept' ? 'verstuurd' : f.status)
  if (doel !== f.status) {
    const r = await sql`
      UPDATE facturen SET status = ${doel}, bijgewerkt_op = NOW()
      WHERE id = ${factuurId} AND status = ${f.status}
      RETURNING id
    `
    if (r[0]) await logFactuur(factuurId, 'status', { oud: f.status, nieuw: doel, reden: opts.reden ?? null })
  }

  // 3. 50/50: met de voorschotfactuur gaat de eindfactuur mee (ook een nummer)
  const meegeopend = await zetEindfactuurMeeOpen(factuurId)

  // 4. Moneybird (nooit blokkerend)
  let moneybird: DefinitiefResultaat['moneybird'] = { synced: false, overgeslagen: 'niet gevraagd' }
  if (opts.sync !== false) {
    moneybird = await syncNaarMoneybird(factuurId)
    for (const id of meegeopend) await syncNaarMoneybird(id)
  }
  return { factuurnummer, meegeopend, moneybird }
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
