import { sql } from '@/lib/db'
import { berekenTotalen } from '@/lib/utils'
import { ensureFactuurKolommen } from '@/lib/facturen'

/* ============================================================
   Eén definitie van de factuurcijfers voor Cijfers, Boekhouding,
   de facturenlijst en Vandaag. Altijd live uit de database (geen
   cache), demo-facturen (is_demo) tellen nooit mee.

   - Openstaand: status 'verstuurd' of 'te_laat' (de deur uit, nog niet betaald).
   - Te laat:    openstaand én (status 'te_laat' of vervaldatum voorbij, NL-datum).
   - Omzet:      betaalde facturen, op factuurdatum. Creditnota's tellen negatief mee, ook als ze
                 nog terugbetaald moeten worden. Vervallen facturen tellen nooit mee.
   Bedragen zijn incl. btw, zoals op de factuur zelf (berekenTotalen).
   ============================================================ */

export const OPEN_FACTUUR_STATUSSEN = ['verstuurd', 'te_laat'] as const

export type FactuurCijfers = {
  open: { aantal: number; bedrag: number }
  teLaat: { aantal: number; bedrag: number }
  concept: number
  omzetMaand: number
  omzetVorigeMaand: number
  betaaldJaar: number
  jaar: number
}

export async function factuurCijfers(): Promise<FactuurCijfers> {
  await ensureFactuurKolommen()
  const rows = await sql`
    SELECT f.status, f.soort, f.regels, f.btw_pct,
           (f.factuurdatum + COALESCE(f.betalingstermijn, 14)) < (NOW() AT TIME ZONE 'Europe/Amsterdam')::date AS verlopen,
           DATE_TRUNC('month', f.factuurdatum) = DATE_TRUNC('month', (NOW() AT TIME ZONE 'Europe/Amsterdam')::date) AS deze_maand,
           DATE_TRUNC('month', f.factuurdatum) = DATE_TRUNC('month', (NOW() AT TIME ZONE 'Europe/Amsterdam')::date - INTERVAL '1 month') AS vorige_maand,
           EXTRACT(YEAR FROM f.factuurdatum) = EXTRACT(YEAR FROM (NOW() AT TIME ZONE 'Europe/Amsterdam')::date) AS dit_jaar,
           EXTRACT(YEAR FROM (NOW() AT TIME ZONE 'Europe/Amsterdam')::date)::int AS jaar
    FROM facturen f
    WHERE NOT f.is_demo
  `
  const c: FactuurCijfers = {
    open: { aantal: 0, bedrag: 0 }, teLaat: { aantal: 0, bedrag: 0 },
    concept: 0, omzetMaand: 0, omzetVorigeMaand: 0, betaaldJaar: 0,
    jaar: Number(rows[0]?.jaar) || new Date().getFullYear(),
  }
  for (const f of rows as any[]) {
    const bedrag = berekenTotalen(Array.isArray(f.regels) ? f.regels : [], 0, Number(f.btw_pct ?? 21)).inclBtw
    if (f.status === 'concept') c.concept++
    if ((OPEN_FACTUUR_STATUSSEN as readonly string[]).includes(f.status)) {
      c.open.aantal++; c.open.bedrag += bedrag
      if (f.status === 'te_laat' || f.verlopen) { c.teLaat.aantal++; c.teLaat.bedrag += bedrag }
    }
    // Creditnota's tellen mee (negatief), ook als ze nog terugbetaald moeten worden
    if (f.status === 'betaald' || (f.soort === 'credit' && f.status === 'terug_te_betalen')) {
      if (f.deze_maand) c.omzetMaand += bedrag
      if (f.vorige_maand) c.omzetVorigeMaand += bedrag
      if (f.dit_jaar) c.betaaldJaar += bedrag
    }
  }
  return c
}
