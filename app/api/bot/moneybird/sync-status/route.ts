import { NextRequest } from 'next/server'
import { sql } from '@/lib/db'
import { botAuth, botJson, botAlleenLezen } from '@/lib/bot-auth'
import { mbFout } from '@/lib/bot-moneybird'
import { syncStatus } from '@/lib/boekhouding-controle'

export const dynamic = 'force-dynamic'

// GET /api/bot/moneybird/sync-status?jaar=2026 — CRM-facturen vs Moneybird: wat is gekoppeld,
// wat ontbreekt en waar verschillen status of bedrag. Alleen lezen; er wordt niets gesynchroniseerd.
// Zelfde logica als de dashboardkaart "Boekhouding sluit niet aan" (lib/boekhouding-controle).
export async function GET(req: NextRequest) {
  const geweigerd = botAuth(req, 'finance')
  if (geweigerd) return geweigerd

  const jaarRaw = req.nextUrl.searchParams.get('jaar') ?? ''
  const jaar = /^\d{4}$/.test(jaarRaw) ? parseInt(jaarRaw) : new Date().getFullYear()

  try {
    const [res, laatsteRows] = await Promise.all([
      syncStatus(jaar),
      sql`SELECT MAX(COALESCE(moneybird_sync_op, bijgewerkt_op)) AS laatst FROM facturen WHERE moneybird_id IS NOT NULL`,
    ])
    return botJson({
      ...res,
      laatst_bijgewerkte_gekoppelde_factuur: laatsteRows[0]?.laatst ?? null,
      toelichting: 'Concepten, vervallen en test-/demofacturen tellen niet mee. "Gekoppeld maar niet gevonden" kan ook een Moneybird-factuurdatum buiten het jaar zijn. De nachtelijke cron probeert facturen die niet in Moneybird staan opnieuw.',
    })
  } catch (err) {
    console.error('[bot/moneybird/sync-status] ophalen mislukt:', mbFout(err))
    return botJson({ fout: 'Ophalen mislukt', detail: mbFout(err) }, 502)
  }
}

export const { POST, PUT, PATCH, DELETE } = botAlleenLezen
