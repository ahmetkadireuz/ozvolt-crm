import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { ensureTikkieKolommen } from '@/lib/tikkie'
import { meldFactuurBetaald } from '@/lib/betaal-melding'
import { naBetaling } from '@/lib/factuur-definitief'
import { logFactuur } from '@/lib/facturen'
import { gelijkGeheim, leesJson } from '@/lib/validatie'

// Moneybird stuurt webhooks bij betalingen
// Stel in via Moneybird → Instellingen → Webhooks
// URL: https://portaal.ozvoltelektro.nl/api/moneybird/webhook
//
// Beveiliging: de body wordt nooit vertrouwd, alleen entity_id (een getal) wordt gebruikt om de
// factuur zelf bij Moneybird op te halen. Moneybird stuurt bij elke melding het `webhook_token`
// mee dat je kreeg bij het aanmaken van de webhook: zet dat in MONEYBIRD_WEBHOOK_TOKEN, dan wordt
// elke melding zonder dat token (constant-time vergeleken) met 401 geweigerd.

export async function POST(req: NextRequest) {
  const gelezen = await leesJson<Record<string, unknown>>(req, { maxBytes: 100_000 })
  if (!gelezen.ok) return gelezen.antwoord
  const body = gelezen.data

  const verwachtToken = process.env.MONEYBIRD_WEBHOOK_TOKEN?.trim()
  if (verwachtToken) {
    const token = typeof body.webhook_token === 'string' ? body.webhook_token : ''
    if (!gelijkGeheim(token, verwachtToken)) {
      console.warn('[moneybird webhook] geweigerd: token ontbreekt of klopt niet')
      return NextResponse.json({ ok: false, error: 'Niet geautoriseerd' }, { status: 401 })
    }
  }

  // Melding voor een andere administratie: negeren
  const adminId = process.env.MONEYBIRD_ADMIN_ID?.trim()
  if (adminId && body.administration_id !== undefined && String(body.administration_id) !== adminId) {
    return NextResponse.json({ ok: true, skip: 'andere administratie' })
  }

  // Moneybird stuurt o.a. 'sales_invoice_state_changed_to_paid', '..._to_late' en
  // 'sales_invoice_updated'. We reageren op elk SalesInvoice-event en halen de status
  // zelf op bij Moneybird — een vervalst bericht kan dus geen status forceren.
  const entity_type = body.entity_type
  // Alleen een numeriek Moneybird-id: komt in de URL naar Moneybird, dus geen '/', '..' of '?'
  const entity_id = typeof body.entity_id === 'string' || typeof body.entity_id === 'number' ? String(body.entity_id) : ''

  if (entity_type === 'SalesInvoice' && /^\d{1,30}$/.test(entity_id) && adminId && process.env.MONEYBIRD_API_TOKEN) {
    try {
      // Zoek factuur op via moneybird_id
      await ensureTikkieKolommen()
      const rows = await sql`
        SELECT id, status, tikkie_betaald_op FROM facturen WHERE moneybird_id = ${entity_id}
      `
      const factuur = rows[0]
      if (!factuur) return NextResponse.json({ ok: true, skip: 'niet gevonden' })
      // Al betaald via Tikkie: Moneybird loopt achter tot de bankkoppeling de betaling matcht
      if (factuur.tikkie_betaald_op) return NextResponse.json({ ok: true, skip: 'betaald via tikkie' })

      // Haal actuele status op uit Moneybird
      const mbRes = await fetch(
        `https://moneybird.com/api/v2/${encodeURIComponent(adminId)}/sales_invoices/${entity_id}`,
        { headers: { Authorization: `Bearer ${process.env.MONEYBIRD_API_TOKEN}` }, cache: 'no-store', signal: AbortSignal.timeout(15_000) }
      )
      if (!mbRes.ok) return NextResponse.json({ ok: false, error: 'Moneybird fetch mislukt' })

      const mbFactuur = await mbRes.json()
      const mbStatus = mbFactuur.state // 'open', 'paid', 'late', etc.

      let nieuweStatus: string | null = null
      if (mbStatus === 'paid') nieuweStatus = 'betaald'
      else if (mbStatus === 'late') nieuweStatus = 'te_laat'

      // Vervallen of al betaald/verrekend in het CRM: niet terugzetten
      if (factuur.status === 'vervallen' || factuur.status === 'betaald') nieuweStatus = null
      if (nieuweStatus && factuur.status !== nieuweStatus) {
        await sql`UPDATE facturen SET status = ${nieuweStatus} WHERE id = ${factuur.id}`
        await logFactuur(Number(factuur.id), 'status', { oud: factuur.status, nieuw: nieuweStatus, reden: 'Moneybird-webhook' })
        if (nieuweStatus === 'betaald') await naBetaling(Number(factuur.id), 'moneybird', mbFactuur.paid_at ?? null)

        // Notificatie aanmaken (+ push, max. één per factuur)
        if (nieuweStatus === 'betaald') {
          await meldFactuurBetaald(Number(factuur.id), 'overschrijving', {
            titel: 'Factuur betaald via Moneybird',
            bericht: 'Factuur is betaald en bijgewerkt in het CRM.',
          })
        }
      }
    } catch (err) {
      console.error('[moneybird webhook]', err)
    }
  }

  return NextResponse.json({ ok: true })
}

// Moneybird verifieert webhook met GET request
export async function GET() {
  return NextResponse.json({ ok: true })
}
