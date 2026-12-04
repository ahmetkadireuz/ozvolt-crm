import { betaalProvider } from '@/lib/betalen'
import { tikkieLinkVoorKlant } from '@/lib/tikkie'
import { raboBetaalLink, ensureBetaalpogingen } from '@/lib/betaalpogingen'

/* ============================================================
   "Betaallink voor factuur X" — één plek voor portaal, mail, PDF,
   offertepagina en factuurscherm.

   BETAAL_PROVIDER=overschrijving (standaard): geen online betaalknop,
     alleen IBAN + QR. Een al bestaande, nog geldige Tikkie wordt nog getoond.
   BETAAL_PROVIDER=rabo: vaste eigen link /betalen/<token>; de Rabo-order
     wordt pas bij "Betalen" gemaakt voor het actuele factuurbedrag.
   Er worden nooit nieuwe Tikkies gemaakt.
   ============================================================ */

export type BetaalSoort = 'tikkie' | 'rabo'
export type Betaallink = { url: string; soort: BetaalSoort }

export { betaalProvider }

/** Kolommen die de betaallink nodig heeft (Tikkie- én Rabo-kolommen) */
export async function ensureBetaalKolommen(): Promise<void> {
  const { ensureTikkieKolommen } = await import('@/lib/tikkie')
  await ensureTikkieKolommen()
  if (betaalProvider() === 'rabo') await ensureBetaalpogingen()
}

/**
 * Betaallink voor een openstaande (deel)factuur, of null (dan alleen IBAN/QR).
 * `f` = een rij uit facturen (SELECT f.*). Alleen server-side aanroepen, nadat is
 * gecontroleerd dat de bezoeker deze factuur mag zien.
 */
export async function betaalLinkVoorFactuur(f: any): Promise<Betaallink | null> {
  if (betaalProvider() === 'rabo') {
    const url = await raboBetaalLink(f).catch(err => {
      console.error('[betaallink rabo]', f?.factuurnummer, err instanceof Error ? err.message : err)
      return null
    })
    if (url) return { url, soort: 'rabo' }
  }
  // Alleen een al bestaande, nog geldige Tikkie (bv. verstuurd vóór de overstap); nooit een nieuwe
  const tikkie = tikkieLinkVoorKlant(f)
  return tikkie ? { url: tikkie, soort: 'tikkie' } : null
}

/** Teksten per soort (knoppen in portaal, mail en PDF) */
export const BETAAL_LABEL: Record<BetaalSoort, { knop: string; kop: string; kleur: string }> = {
  tikkie: { knop: 'Betaal met Tikkie', kop: 'Betaal met Tikkie', kleur: '#413f80' },
  rabo: { knop: 'Betalen met iDEAL | Wero', kop: 'Betalen met iDEAL | Wero', kleur: '#cc0066' },
}
