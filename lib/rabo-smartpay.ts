import { createHmac, timingSafeEqual } from 'crypto'

/* ============================================================
   Rabo Smart Pay — Online Payment API (voorheen OmniKassa 2.0)

   Gebouwd naar de officiële PHP-SDK van de Rabobank
   (github.com/rabobank-nederland/omnikassa-php-sdk, v1.18.x):
   - access token:  GET  /omnikassa-api/gatekeeper/refresh   (Bearer = refresh token)
   - order:         POST /omnikassa-api/order/server/api/v2/order
   - webhook-data:  GET  /omnikassa-api/order/server/api/events/results/<eventName>
                    (Bearer = `authentication` uit de melding)
   - order-status:  GET  /v2/orders/<omnikassaOrderId>      (vangnet)
   - handtekening:  HMAC-SHA512 (hex) over de velden, platgeslagen en met ',' gescheiden.

   Env: RABO_SMARTPAY_OMGEVING=sandbox|productie, RABO_SMARTPAY_REFRESH_TOKEN,
        RABO_SMARTPAY_SIGNING_KEY, RABO_SMARTPAY_POI_ID (optioneel, extra controle)
   Nooit sleutels of tokens loggen.
   ============================================================ */

const BASIS = {
  productie: 'https://api.pay.rabobank.nl',
  sandbox: 'https://api.pay-sandbox.rabobank.nl',
}

export function raboOmgeving(): 'sandbox' | 'productie' {
  return (process.env.RABO_SMARTPAY_OMGEVING ?? '').trim().toLowerCase() === 'productie' ? 'productie' : 'sandbox'
}

export function raboAan(): boolean {
  return !!(process.env.RABO_SMARTPAY_REFRESH_TOKEN?.trim() && process.env.RABO_SMARTPAY_SIGNING_KEY?.trim())
}

export class RaboFout extends Error {
  status: number
  constructor(melding: string, status = 0) {
    super(melding)
    this.status = status
  }
}

/* ── Handtekening ──────────────────────────────────────────────────────── */

type Veld = string | number | boolean | null | undefined | Veld[]

/** Zelfde als de SDK: recursief platslaan, null → '', booleans als 'true'/'false', join met ',' */
export function handtekeningData(velden: Veld[]): string {
  const plat: string[] = []
  const loop = (v: Veld) => {
    if (Array.isArray(v)) { v.forEach(loop); return }
    if (v === null || v === undefined) { plat.push(''); return }
    plat.push(typeof v === 'boolean' ? (v ? 'true' : 'false') : String(v))
  }
  velden.forEach(loop)
  return plat.join(',')
}

/**
 * Sleutelvarianten: de SDK (en zijn testvectoren) gebruiken de signing key zoals hij is; oudere
 * Rabo-documentatie zegt de key eerst te base64-decoderen. We accepteren een handtekening die met
 * één van beide klopt — beide zijn alleen met de geheime sleutel te maken.
 */
function sleutels(): Buffer[] {
  const ruw = process.env.RABO_SMARTPAY_SIGNING_KEY?.trim()
  if (!ruw) return []
  const lijst = [Buffer.from(ruw, 'utf8')]
  if (/^[A-Za-z0-9+/]+={0,2}$/.test(ruw) && ruw.length % 4 === 0) {
    const dec = Buffer.from(ruw, 'base64')
    if (dec.length > 0) lijst.push(dec)
  }
  return lijst
}

export function hmacHex(data: string, sleutel: Buffer | string): string {
  return createHmac('sha512', sleutel).update(data, 'utf8').digest('hex')
}

/** true als `signature` (hex) klopt voor deze velden; false bij ontbrekende of foute handtekening */
export function handtekeningKlopt(velden: Veld[], signature: unknown): boolean {
  if (typeof signature !== 'string' || !/^[0-9a-fA-F]{128}$/.test(signature)) return false
  const data = handtekeningData(velden)
  const gekregen = Buffer.from(signature.toLowerCase(), 'hex')
  return sleutels().some(k => {
    const verwacht = Buffer.from(hmacHex(data, k), 'hex')
    return verwacht.length === gekregen.length && timingSafeEqual(verwacht, gekregen)
  })
}

/* ── HTTP ──────────────────────────────────────────────────────────────── */

async function raboFetch(pad: string, init: { method?: string; token: string; body?: unknown }): Promise<any> {
  let res: Response
  try {
    res = await fetch(BASIS[raboOmgeving()] + pad, {
      method: init.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${init.token}`,
        Accept: 'application/json',
        'X-Api-User-Agent': 'OzvoltCRM/1.0',
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: 'no-store',
    })
  } catch (err) {
    throw new RaboFout(`Rabo Smart Pay is niet bereikbaar: ${err instanceof Error ? err.message : String(err)}`)
  }
  const tekst = await res.text()
  let body: any = null
  try { body = tekst ? JSON.parse(tekst) : null } catch { body = null }
  if (!res.ok) {
    const detail = [body?.errorCode, body?.errorMessage ?? body?.consumerMessage ?? body?.message].filter(Boolean).join(' — ')
    if (res.status === 401 || res.status === 403) {
      throw new RaboFout(`Geen toegang bij Rabo Smart Pay (HTTP ${res.status})${detail ? ` [${detail}]` : ''} — controleer token en omgeving (${raboOmgeving()})`, res.status)
    }
    throw new RaboFout(`Rabo Smart Pay gaf een fout (HTTP ${res.status})${detail ? ` [${detail}]` : ''}`, res.status)
  }
  return body
}

/* ── Access token (server-side gecachet tot kort voor verloop) ─────────── */

let _token: { token: string; geldigTot: number; omgeving: string } | null = null

export async function raboAccessToken(forceer = false): Promise<string> {
  const refresh = process.env.RABO_SMARTPAY_REFRESH_TOKEN?.trim()
  if (!refresh) throw new RaboFout('Rabo Smart Pay is niet ingesteld (RABO_SMARTPAY_REFRESH_TOKEN ontbreekt)')
  // Ruim voor verloop vernieuwen (min. 60 s marge)
  if (!forceer && _token && _token.omgeving === raboOmgeving() && _token.geldigTot - Date.now() > 60_000) return _token.token
  const data = await raboFetch('/omnikassa-api/gatekeeper/refresh', { token: refresh })
  const token: unknown = data?.token
  if (typeof token !== 'string' || !token) throw new RaboFout('Rabo Smart Pay gaf geen access token terug', 502)
  const geldigTot = data?.validUntil ? Date.parse(data.validUntil) : NaN
  const duur = Number(data?.durationInMillis)
  _token = {
    token,
    // 5% marge zoals de SDK
    geldigTot: Number.isFinite(geldigTot) ? geldigTot - (Number.isFinite(duur) ? duur * 0.05 : 0) : Date.now() + 5 * 60_000,
    omgeving: raboOmgeving(),
  }
  return token
}

/** Eén keer opnieuw proberen met een vers token bij 401 */
async function metToken<T>(fn: (token: string) => Promise<T>): Promise<T> {
  try {
    return await fn(await raboAccessToken())
  } catch (err) {
    if (err instanceof RaboFout && err.status === 401) return fn(await raboAccessToken(true))
    throw err
  }
}

/* ── Order aanmaken ────────────────────────────────────────────────────── */

export async function maakRaboOrder(p: {
  merchantOrderId: string
  omschrijving: string
  bedragCenten: number
  returnUrl: string
}): Promise<{ redirectUrl: string; omnikassaOrderId: string }> {
  if (!Number.isInteger(p.bedragCenten) || p.bedragCenten <= 0) throw new RaboFout('Bedrag moet groter dan € 0 zijn')
  if (!/^[A-Za-z0-9]{1,24}$/.test(p.merchantOrderId)) throw new RaboFout('Ongeldig order-ID')
  const body = {
    timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, '+00:00'),
    merchantOrderId: p.merchantOrderId,
    description: p.omschrijving.slice(0, 35),
    amount: { currency: 'EUR', amount: p.bedragCenten },
    language: 'NL',
    merchantReturnURL: p.returnUrl,
    paymentBrand: 'IDEAL',
    paymentBrandForce: 'FORCE_ONCE',
  }
  const data = await metToken(token => raboFetch('/omnikassa-api/order/server/api/v2/order', { method: 'POST', token, body }))
  if (typeof data?.redirectUrl !== 'string' || !data.redirectUrl.startsWith('https://')) {
    throw new RaboFout('Rabo Smart Pay gaf geen betaalpagina terug', 502)
  }
  return { redirectUrl: data.redirectUrl, omnikassaOrderId: String(data.omnikassaOrderId ?? '') }
}

/* ── Webhook ───────────────────────────────────────────────────────────── */

export type RaboMelding = { authentication: string; expiry: string; eventName: string; poiId: number | string; signature: string }

/** Controleert handtekening, verloop en poiId van een webhookmelding. Geeft een reden terug als hij niet klopt. */
export function controleerMelding(m: any): { ok: true; melding: RaboMelding } | { ok: false; reden: string } {
  if (!m || typeof m !== 'object') return { ok: false, reden: 'geen JSON' }
  const { authentication, expiry, eventName, poiId, signature } = m
  if (typeof authentication !== 'string' || typeof expiry !== 'string' || typeof eventName !== 'string' || poiId === undefined || poiId === null) {
    return { ok: false, reden: 'velden ontbreken' }
  }
  if (!signature) return { ok: false, reden: 'handtekening ontbreekt' }
  if (!handtekeningKlopt([authentication, expiry, eventName, poiId], signature)) return { ok: false, reden: 'handtekening klopt niet' }
  const verloop = Date.parse(expiry)
  if (!Number.isFinite(verloop) || verloop < Date.now()) return { ok: false, reden: 'melding verlopen' }
  if (eventName !== 'merchant.order.status.changed') return { ok: false, reden: `onbekend event ${eventName}` }
  const verwachtPoi = process.env.RABO_SMARTPAY_POI_ID?.trim()
  if (verwachtPoi && String(poiId) !== verwachtPoi) return { ok: false, reden: 'onbekend poiId' }
  return { ok: true, melding: { authentication, expiry, eventName, poiId, signature } }
}

export type RaboOrderResultaat = {
  merchantOrderId: string
  omnikassaOrderId: string
  poiId: number | string
  orderStatus: string
  orderStatusDateTime: string
  errorCode: string | null
  paidAmount: { currency: string; amount: number } | null
  totalAmount: { currency: string; amount: number } | null
  transactions?: any[]
}

const geldVelden = (g: any) => (g ? [g.currency, g.amount] : [null, null])

function resultaatVelden(r: any): Veld[] {
  const velden: Veld[] = [
    r.merchantOrderId, r.omnikassaOrderId, r.poiId, r.orderStatus, r.orderStatusDateTime,
    r.errorCode, geldVelden(r.paidAmount), geldVelden(r.totalAmount),
  ]
  for (const t of Array.isArray(r.transactions) ? r.transactions : []) {
    velden.push([t.id, t.paymentBrand, t.type, t.status, geldVelden(t.amount), geldVelden(t.confirmedAmount), t.startTime, t.lastUpdateTime])
  }
  return velden
}

/**
 * Haalt met het token uit de melding de orderresultaten op (alle pagina's) en controleert
 * de handtekening van elke pagina. Gooit bij een foute handtekening.
 */
export async function haalOrderResultaten(m: RaboMelding): Promise<RaboOrderResultaat[]> {
  const alle: RaboOrderResultaat[] = []
  for (let pagina = 0; pagina < 20; pagina++) {
    const data = await raboFetch(`/omnikassa-api/order/server/api/events/results/${encodeURIComponent(m.eventName)}`, { token: m.authentication })
    const lijst: any[] = Array.isArray(data?.orderResults) ? data.orderResults : []
    const meer = !!data?.moreOrderResultsAvailable
    if (!handtekeningKlopt([meer, lijst.map(resultaatVelden)], data?.signature)) {
      throw new RaboFout('Handtekening van de orderresultaten klopt niet', 400)
    }
    alle.push(...lijst)
    if (!meer) break
  }
  return alle
}

/** Vangnet: status van één order (bv. klant komt terug zonder dat de webhook er al was) */
export async function haalRaboOrder(omnikassaOrderId: string): Promise<{ id: string; merchantOrderId: string; status: string; totalAmount: { currency: string; amount: number } | null; transactions: any[] }> {
  const data = await metToken(token => raboFetch(`/v2/orders/${encodeURIComponent(omnikassaOrderId)}`, { token }))
  const o = data?.order ?? data
  return {
    id: String(o?.id ?? ''),
    merchantOrderId: String(o?.merchantOrderId ?? ''),
    status: String(o?.status ?? ''),
    totalAmount: o?.totalAmount ?? null,
    transactions: Array.isArray(o?.transactions) ? o.transactions : [],
  }
}

/** Testknop: alleen de refresh-call */
export async function testRaboKoppeling(): Promise<{ ok: boolean; melding: string }> {
  if (!process.env.RABO_SMARTPAY_REFRESH_TOKEN?.trim()) return { ok: false, melding: '✗ RABO_SMARTPAY_REFRESH_TOKEN ontbreekt' }
  try {
    await raboAccessToken(true)
    const sleutel = process.env.RABO_SMARTPAY_SIGNING_KEY?.trim() ? '' : ' Let op: RABO_SMARTPAY_SIGNING_KEY ontbreekt — webhookmeldingen worden geweigerd.'
    return { ok: true, melding: `✓ Gekoppeld (omgeving: ${raboOmgeving()}).${sleutel}` }
  } catch (err) {
    return { ok: false, melding: '✗ ' + (err instanceof Error ? err.message : String(err)) }
  }
}
