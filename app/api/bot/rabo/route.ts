import { NextRequest } from 'next/server'
import { sql } from '@/lib/db'
import { botAuth, botJson } from '@/lib/bot-auth'
import { betaalProvider, ibanAanwezig } from '@/lib/betalen'
import { raboAan, raboOmgeving, testRaboKoppeling } from '@/lib/rabo-smartpay'
import { ensureBetaalpogingen } from '@/lib/betaalpogingen'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// GET /api/bot/rabo — diagnose van de Rabo Smart Pay-koppeling. Alleen lezen.
// Nooit (delen van) sleutels, tokens of betaallinks in het antwoord: alleen ja/nee en statussen.
export async function GET(req: NextRequest) {
  const geweigerd = botAuth(req, 'finance')
  if (geweigerd) return geweigerd

  await ensureBetaalpogingen()
  const [test, meldingen, pogingen] = await Promise.all([
    raboAan() ? testRaboKoppeling() : Promise.resolve({ ok: false, melding: 'Rabo-env ontbreekt' }),
    sql`
      SELECT titel, bericht, aangemaakt_op FROM admin_notifications
      WHERE type IN ('rabo_fout', 'rabo_afwijkend') ORDER BY aangemaakt_op DESC LIMIT 10
    `,
    sql`
      SELECT p.id, p.factuur_id, f.factuurnummer, p.bedrag_centen, p.status, p.aangemaakt_op, p.afgerond_op, p.fout
      FROM betaalpogingen p JOIN facturen f ON f.id = p.factuur_id
      ORDER BY p.id DESC LIMIT 20
    `,
  ])

  return botJson({
    provider: betaalProvider(),
    omgeving: raboOmgeving(),
    env: {
      BETAAL_PROVIDER: !!process.env.BETAAL_PROVIDER,
      RABO_SMARTPAY_OMGEVING: !!process.env.RABO_SMARTPAY_OMGEVING,
      RABO_SMARTPAY_REFRESH_TOKEN: !!process.env.RABO_SMARTPAY_REFRESH_TOKEN,
      RABO_SMARTPAY_SIGNING_KEY: !!process.env.RABO_SMARTPAY_SIGNING_KEY,
      RABO_SMARTPAY_POI_ID: !!process.env.RABO_SMARTPAY_POI_ID,
      BEDRIJF_IBAN: ibanAanwezig(),
      SITE_URL: !!process.env.SITE_URL,
    },
    test,
    meldingen,
    pogingen,
  })
}
