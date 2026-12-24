/* ============================================================
   Tests voor de beveiliging van webhooks, cron, bot-API en uploads.
   Geen database nodig: `@/lib/db` is vervangen door een spion (tests/mocks/db-spy.ts) die alleen
   bijhoudt óf er een query is gedaan, en `fetch` is vervangen zodat er nooit iets naar
   Rabo/Tikkie/Moneybird gaat.

   Starten:
     TSX_TSCONFIG_PATH=tests/tsconfig.webhooks.json NODE_PATH=<map met tsx> \
     npx tsx --test tests/webhooks.test.ts
   ============================================================ */
import { test, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'

// Vaste test-geheimen (geen echte sleutels)
process.env.RABO_SMARTPAY_SIGNING_KEY = 'dGVzdC1zaWduaW5nLXNsZXV0ZWwtdm9vci1kZS13ZWJob29rLXRlc3Q='
process.env.RABO_SMARTPAY_REFRESH_TOKEN = 'test-refresh'
delete process.env.RABO_SMARTPAY_POI_ID
process.env.TIKKIE_WEBHOOK_SECRET = 'tikkie-test-geheim'
process.env.TIKKIE_API_KEY = 'x'
process.env.TIKKIE_APP_TOKEN = 'x'
process.env.MONEYBIRD_WEBHOOK_TOKEN = 'mb-test-token'
process.env.MONEYBIRD_ADMIN_ID = '123'
process.env.MONEYBIRD_API_TOKEN = 'mb-api'
process.env.CRON_SECRET = 'cron-test-geheim'
process.env.BOT_API_KEY = 'bot-crm-sleutel'
process.env.BOT_API_KEY_FINANCE = 'bot-finance-sleutel'
delete process.env.BOT_SCHRIJVEN

import { sqlAanroepen, resetSql } from '@/lib/db'
import { hmacHex, handtekeningData } from '@/lib/rabo-smartpay'
import { herkenType, controleerUpload, uploadTeGroot } from '@/lib/upload-controle'
import { isEigenFout, eigenFoutmelding } from '@/lib/foutmelding'
import { POST as raboWebhook } from '@/app/api/webhooks/rabo/route'
import { POST as tikkieWebhook } from '@/app/api/webhooks/tikkie/route'
import { POST as moneybirdWebhook } from '@/app/api/moneybird/webhook/route'
import { GET as cron } from '@/app/api/cron/route'
import { GET as cronMoneybird } from '@/app/api/cron/moneybird/route'
import { GET as botKlanten } from '@/app/api/bot/klanten/route'
import { POST as botOfferteMaken } from '@/app/api/bot/offertes/route'

// ── fetch-spion ─────────────────────────────────────────────────────────
const echteFetch = globalThis.fetch
let fetchAanroepen: string[] = []
let fetchAntwoord: (url: string) => Response = () => new Response('{}', { status: 500 })

beforeEach(() => {
  resetSql()
  fetchAanroepen = []
  fetchAntwoord = () => new Response('{}', { status: 500 })
  globalThis.fetch = (async (input: any) => {
    const url = typeof input === 'string' ? input : input?.url ?? String(input)
    fetchAanroepen.push(url)
    return fetchAntwoord(url)
  }) as typeof fetch
})
afterEach(() => { globalThis.fetch = echteFetch })

const post = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  new NextRequest(url, {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...headers },
  })
const get = (url: string, headers: Record<string, string> = {}) => new NextRequest(url, { headers })

function nietsGedaan() {
  assert.equal(sqlAanroepen.length, 0, `geen database-query verwacht, wel: ${sqlAanroepen.join(' | ')}`)
  assert.equal(fetchAanroepen.length, 0, `geen externe aanroep verwacht, wel: ${fetchAanroepen.join(' | ')}`)
}

// ── Rabo Smart Pay ──────────────────────────────────────────────────────
const sleutel = process.env.RABO_SMARTPAY_SIGNING_KEY!
function raboMelding(over: Partial<Record<string, unknown>> = {}) {
  const m: Record<string, unknown> = {
    authentication: 'tok-abc',
    expiry: new Date(Date.now() + 10 * 60_000).toISOString(),
    eventName: 'merchant.order.status.changed',
    poiId: 1234,
    ...over,
  }
  if (!('signature' in over)) {
    m.signature = hmacHex(handtekeningData([m.authentication as string, m.expiry as string, m.eventName as string, m.poiId as number]), sleutel)
  }
  return m
}

test('rabo: zonder handtekening → 401, niets opgehaald of gewijzigd', async () => {
  const m = raboMelding({ signature: undefined })
  delete m.signature
  const r = await raboWebhook(post('http://localhost/api/webhooks/rabo', m))
  assert.equal(r.status, 401)
  nietsGedaan()
})

test('rabo: foute handtekening → 401', async () => {
  const r = await raboWebhook(post('http://localhost/api/webhooks/rabo', raboMelding({ signature: 'ab'.repeat(64) })))
  assert.equal(r.status, 401)
  nietsGedaan()
})

test('rabo: handtekening van een gewijzigd veld → 401', async () => {
  const m = raboMelding()
  m.authentication = 'ander-token'
  const r = await raboWebhook(post('http://localhost/api/webhooks/rabo', m))
  assert.equal(r.status, 401)
  nietsGedaan()
})

test('rabo: verlopen melding (wel geldig ondertekend) → 401', async () => {
  const r = await raboWebhook(post('http://localhost/api/webhooks/rabo', raboMelding({ expiry: '2020-01-01T00:00:00Z' })))
  assert.equal(r.status, 401)
  nietsGedaan()
})

test('rabo: geen JSON / te grote body → 401', async () => {
  const r1 = await raboWebhook(post('http://localhost/api/webhooks/rabo', 'geen json'))
  assert.equal(r1.status, 401)
  const r2 = await raboWebhook(post('http://localhost/api/webhooks/rabo', JSON.stringify({ x: 'a'.repeat(50_000) })))
  assert.equal(r2.status, 401)
  nietsGedaan()
})

test('rabo: zonder signing key in env wordt elke melding geweigerd', async () => {
  const m = raboMelding()
  const bewaard = process.env.RABO_SMARTPAY_SIGNING_KEY
  delete process.env.RABO_SMARTPAY_SIGNING_KEY
  try {
    const r = await raboWebhook(post('http://localhost/api/webhooks/rabo', m))
    assert.equal(r.status, 401)
    nietsGedaan()
  } finally {
    process.env.RABO_SMARTPAY_SIGNING_KEY = bewaard
  }
})

test('rabo: geldige melding → resultaten opgehaald (met gecontroleerde handtekening)', async () => {
  fetchAntwoord = () => new Response(JSON.stringify({
    moreOrderResultsAvailable: false, orderResults: [],
    signature: hmacHex(handtekeningData([false, []]), sleutel),
  }), { status: 200 })
  const r = await raboWebhook(post('http://localhost/api/webhooks/rabo', raboMelding()))
  assert.equal(r.status, 200)
  assert.equal(fetchAanroepen.length, 1)
  assert.match(fetchAanroepen[0], /events\/results\/merchant\.order\.status\.changed$/)
  assert.equal(sqlAanroepen.length, 0)
})

test('rabo: resultaten met foute handtekening worden niet verwerkt', async () => {
  fetchAntwoord = () => new Response(JSON.stringify({
    moreOrderResultsAvailable: false,
    orderResults: [{ merchantOrderId: 'X', omnikassaOrderId: 'Y', poiId: 1, orderStatus: 'COMPLETED', orderStatusDateTime: '', errorCode: null, paidAmount: null, totalAmount: null }],
    signature: 'cd'.repeat(64),
  }), { status: 200 })
  const r = await raboWebhook(post('http://localhost/api/webhooks/rabo', raboMelding()))
  assert.equal(r.status, 500)
  assert.equal(sqlAanroepen.length, 0)
})

// ── Tikkie ──────────────────────────────────────────────────────────────
test('tikkie: zonder of met foute sleutel → 401, niets gedaan', async () => {
  const body = { paymentRequestToken: 'abc123' }
  const r1 = await tikkieWebhook(post('http://localhost/api/webhooks/tikkie', body))
  assert.equal(r1.status, 401)
  const r2 = await tikkieWebhook(post('http://localhost/api/webhooks/tikkie?sleutel=fout', body))
  assert.equal(r2.status, 401)
  nietsGedaan()
})

test('tikkie: juiste sleutel, ongeldig token → 200 overgeslagen zonder query', async () => {
  const r = await tikkieWebhook(post('http://localhost/api/webhooks/tikkie?sleutel=tikkie-test-geheim', { paymentRequestToken: '../x' }))
  assert.equal(r.status, 200)
  assert.equal((await r.json()).skip, 'geen betaalverzoek')
  nietsGedaan()
})

// ── Moneybird ───────────────────────────────────────────────────────────
test('moneybird: zonder of met fout webhook_token → 401, niets gedaan', async () => {
  const body = { entity_type: 'SalesInvoice', entity_id: '42', administration_id: '123', state: 'paid' }
  const r1 = await moneybirdWebhook(post('http://localhost/api/moneybird/webhook', body))
  assert.equal(r1.status, 401)
  const r2 = await moneybirdWebhook(post('http://localhost/api/moneybird/webhook', { ...body, webhook_token: 'fout' }))
  assert.equal(r2.status, 401)
  nietsGedaan()
})

test('moneybird: niet-numeriek entity_id wordt nooit in een URL of query gebruikt', async () => {
  const r = await moneybirdWebhook(post('http://localhost/api/moneybird/webhook', {
    entity_type: 'SalesInvoice', entity_id: '../contacts', administration_id: '123', webhook_token: 'mb-test-token',
  }))
  assert.equal(r.status, 200)
  nietsGedaan()
})

test('moneybird: andere administratie wordt genegeerd', async () => {
  const r = await moneybirdWebhook(post('http://localhost/api/moneybird/webhook', {
    entity_type: 'SalesInvoice', entity_id: '42', administration_id: '999', webhook_token: 'mb-test-token',
  }))
  assert.equal(r.status, 200)
  nietsGedaan()
})

test('moneybird: geldige melding zoekt alleen de factuur op (status komt nooit uit de body)', async () => {
  const r = await moneybirdWebhook(post('http://localhost/api/moneybird/webhook', {
    entity_type: 'SalesInvoice', entity_id: '42', administration_id: '123', webhook_token: 'mb-test-token', state: 'paid',
  }))
  assert.equal(r.status, 200)
  // De spion geeft geen factuur terug → geen UPDATE en geen aanroep naar Moneybird
  assert.ok(sqlAanroepen.some(q => /FROM facturen WHERE moneybird_id/.test(q)))
  assert.ok(!sqlAanroepen.some(q => /UPDATE facturen/.test(q)))
})

// ── Cron ────────────────────────────────────────────────────────────────
test('cron: zonder, met fout of zonder ingesteld CRON_SECRET → 401, niets gedaan', async () => {
  assert.equal((await cron(get('http://localhost/api/cron'))).status, 401)
  assert.equal((await cron(get('http://localhost/api/cron', { authorization: 'Bearer fout' }))).status, 401)
  assert.equal((await cron(get('http://localhost/api/cron?token=fout'))).status, 401)
  assert.equal((await cronMoneybird(get('http://localhost/api/cron/moneybird', { authorization: 'Bearer cron-test-geheim-x' }))).status, 401)
  const bewaard = process.env.CRON_SECRET
  delete process.env.CRON_SECRET
  try {
    assert.equal((await cron(get('http://localhost/api/cron', { authorization: 'Bearer ' }))).status, 401)
    assert.equal((await cronMoneybird(get('http://localhost/api/cron/moneybird'))).status, 401)
  } finally {
    process.env.CRON_SECRET = bewaard
  }
  nietsGedaan()
})

// ── Bot-API ─────────────────────────────────────────────────────────────
test('bot: zonder of met foute sleutel → 401, niets gedaan', async () => {
  assert.equal((await botKlanten(get('http://localhost/api/bot/klanten'))).status, 401)
  assert.equal((await botKlanten(get('http://localhost/api/bot/klanten', { authorization: 'Bearer fout' }))).status, 401)
  assert.equal((await botKlanten(get('http://localhost/api/bot/klanten', { 'x-api-key': 'bot-crm-sleutel-x' }))).status, 401)
  nietsGedaan()
})

test('bot: schrijven zonder BOT_SCHRIJVEN=aan → 403, niets aangemaakt', async () => {
  const body = { klant: { naam: 'Test' }, project: { type_werk: 'Groepenkast' }, regels: [{ omschrijving: 'x', aantal: 1, prijs_ex_btw: 1, btw_tarief: 21 }] }
  const r1 = await botOfferteMaken(post('http://localhost/api/bot/offertes', body))
  assert.equal(r1.status, 401)
  const r2 = await botOfferteMaken(post('http://localhost/api/bot/offertes', body, { authorization: 'Bearer bot-crm-sleutel' }))
  assert.equal(r2.status, 403)
  nietsGedaan()
})

test('bot: schrijven met ongeldige body → 400 zonder query', async () => {
  process.env.BOT_SCHRIJVEN = 'aan'
  try {
    const r = await botOfferteMaken(post('http://localhost/api/bot/offertes', { regels: 'geen lijst' }, { authorization: 'Bearer bot-crm-sleutel' }))
    assert.equal(r.status, 400)
    nietsGedaan()
  } finally {
    delete process.env.BOT_SCHRIJVEN
  }
})

// ── Uploads ─────────────────────────────────────────────────────────────
const pad = (kop: number[] | string) => {
  const b = Buffer.alloc(32)
  ;(typeof kop === 'string' ? Buffer.from(kop, 'latin1') : Buffer.from(kop)).copy(b)
  return b
}

test('upload-controle: type op inhoud (magic bytes)', () => {
  assert.equal(herkenType(pad([0xff, 0xd8, 0xff, 0xe0])), 'jpg')
  assert.equal(herkenType(pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'png')
  assert.equal(herkenType(pad('GIF89a')), 'gif')
  assert.equal(herkenType(pad('RIFF\0\0\0\0WEBP')), 'webp')
  assert.equal(herkenType(pad('\0\0\0\x18ftypheic')), 'heic')
  assert.equal(herkenType(pad('%PDF-1.7')), 'pdf')
  assert.equal(herkenType(pad('<svg onload=alert(1)>')), null)
  assert.equal(herkenType(pad('<html><script>')), null)
  assert.equal(herkenType(Buffer.from([0xff, 0xd8])), null) // te kort
})

test('upload-controle: HTML met .jpg-naam en image/jpeg-mime wordt geweigerd', async () => {
  const f = new File([Buffer.from('<html><script>alert(1)</script></html>')], 'foto.jpg', { type: 'image/jpeg' })
  const r = await controleerUpload(f, { toegestaan: ['jpg', 'png'], maxBytes: 1024 })
  assert.equal(r.ok, false)
})

test('upload-controle: te groot, leeg of geen bestand → fout; geldig → bytes + nette naam', async () => {
  const groot = new File([pad([0xff, 0xd8, 0xff]), Buffer.alloc(2000)], 'x.jpg')
  assert.equal((await controleerUpload(groot, { toegestaan: ['jpg'], maxBytes: 1000 })).ok, false)
  assert.equal((await controleerUpload(new File([], 'x.jpg'), { toegestaan: ['jpg'], maxBytes: 1000 })).ok, false)
  assert.equal((await controleerUpload('tekst', { toegestaan: ['jpg'], maxBytes: 1000 })).ok, false)
  const goed = await controleerUpload(new File([pad([0xff, 0xd8, 0xff])], '../../etc/<passwd>.jpg'), { toegestaan: ['jpg'], maxBytes: 1000 })
  assert.ok(goed.ok)
  if (goed.ok) {
    assert.equal(goed.type, 'jpg')
    assert.equal(goed.mime, 'image/jpeg')
    assert.ok(!goed.naam?.includes('/'))
  }
})

test('upload-controle: Content-Length ver boven het maximum → 413 vóór het inlezen', () => {
  const req = new Request('http://localhost/x', { method: 'POST', headers: { 'content-length': String(50 * 1024 * 1024) } })
  assert.equal(uploadTeGroot(req, 6 * 1024 * 1024)?.status, 413)
  const klein = new Request('http://localhost/x', { method: 'POST', headers: { 'content-length': '1000' } })
  assert.equal(uploadTeGroot(klein, 6 * 1024 * 1024), null)
})

// ── Foutmeldingen ───────────────────────────────────────────────────────
test('foutmelding: eigen meldingen wel, database-/driverfouten nooit', () => {
  assert.equal(eigenFoutmelding(new Error('Factuur is al definitief'), 'x'), 'Factuur is al definitief')
  class NeonDbError extends Error { code = '23505'; severity = 'ERROR' }
  const orig = console.error
  console.error = () => {}
  try {
    assert.equal(isEigenFout(new NeonDbError('duplicate key value violates unique constraint "facturen_pkey"')), false)
    assert.equal(eigenFoutmelding(new NeonDbError('relation "x" does not exist'), 'Opslaan mislukt'), 'Opslaan mislukt')
    assert.equal(eigenFoutmelding(new TypeError("Cannot read properties of undefined (reading 'id')"), 'Mislukt'), 'Mislukt')
    const metCode = Object.assign(new Error('column "x" does not exist'), { code: '42703' })
    assert.equal(eigenFoutmelding(metCode, 'Mislukt'), 'Mislukt')
    assert.equal(eigenFoutmelding('string', 'Mislukt'), 'Mislukt')
  } finally {
    console.error = orig
  }
})
