/* ============================================================
   Tests beveiliging A: login-migratie, gebruikersaccounts, rate limit,
   sessie-intrekking, meekijk (alleen lezen), CSRF, 401 op admin-routes en IDOR.
   Draait tegen een WEGWERP-Postgres (nooit productie; de db-mock weigert neon/vercel-URL's).

     TEST_DATABASE_URL=postgres://postgres@localhost:54329/postgres \
     TSX_TSCONFIG_PATH=tests/tsconfig.beveiliging.json NODE_PATH=<map met pg+tsx> \
     tsx --test tests/beveiliging.test.ts
   ============================================================ */
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, statSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import bcrypt from 'bcryptjs'
import { NextRequest } from 'next/server'

process.env.SESSION_SECRET = 'test-geheim-alleen-voor-tests-minimaal-32-tekens!!'
delete process.env.MONEYBIRD_API_TOKEN
delete process.env.RABO_SMARTPAY_REFRESH_TOKEN
delete process.env.TIKKIE_API_KEY

import { pool } from '@/lib/db'
import { zetTestSessie } from '@/lib/session'
import { zetTestKlant } from '@/lib/klant-sessie'
import { POST as login } from '@/app/api/auth/login/route'
import { POST as wachtwoordWijzigen } from '@/app/api/auth/wachtwoord/route'
import { POST as gebruikerAanmaken, GET as gebruikersLijst } from '@/app/api/gebruikers/route'
import { PATCH as gebruikerWijzigen } from '@/app/api/gebruikers/[id]/route'
import { GET as klantLogin } from '@/app/api/klant/login/route'
import { proxy } from '@/proxy'
import { berekenBlokkade, LIMIET_GEBRUIKER, APPARAAT_COOKIE } from '@/lib/login-beveiliging'
import { wisSessieCache } from '@/lib/gebruikers-status'
import { maakSessieToken, leesSessieToken, controleerSessieToken, SESSIE_COOKIE } from '@/lib/sessie-kern'
import { meekijkMag, normaliseerRol } from '@/lib/rollen'
import { zelfdeHerkomst } from '@/lib/csrf'
import { veiligPad, gelijkGeheim } from '@/lib/validatie'

const ADMIN = 'ahmet'
const ENV_WW = 'oud-env-wachtwoord-123'

let ipTeller = 1
/** Elke test een eigen IP, zodat de IP-limiet van andere tests niet meetelt. */
const nieuwIp = () => `10.0.0.${ipTeller++}`

function loginReq(gebruikersnaam: string, wachtwoord: string, opties: { ip?: string; apparaat?: string } = {}) {
  const body = new URLSearchParams({ username: gebruikersnaam, password: wachtwoord })
  const headers: Record<string, string> = {
    'content-type': 'application/x-www-form-urlencoded',
    'x-real-ip': opties.ip ?? '10.9.9.9',
    'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1',
  }
  if (opties.apparaat) headers.cookie = `${APPARAAT_COOKIE}=${opties.apparaat}`
  return new NextRequest('http://localhost/api/auth/login', { method: 'POST', body, headers })
}

function cookieUit(res: Response, naam: string): string | null {
  const alle = (res.headers as any).getSetCookie?.() as string[] ?? []
  const c = alle.find(x => x.startsWith(naam + '='))
  return c ? c.split(';')[0].slice(naam.length + 1) : null
}

async function leegTabellen() {
  await pool.query('DROP TABLE IF EXISTS gebruikers, login_pogingen, login_log CASCADE')
  // ensure*-functies onthouden "tabel bestaat": opnieuw aanmaken via een eerste aanroep
  await pool.query(`CREATE TABLE IF NOT EXISTS gebruikers (
    id SERIAL PRIMARY KEY, gebruikersnaam VARCHAR(100) NOT NULL UNIQUE, naam VARCHAR(200) NOT NULL DEFAULT '',
    wachtwoord_hash TEXT NOT NULL, rol VARCHAR(20) NOT NULL DEFAULT 'meekijk', actief BOOLEAN NOT NULL DEFAULT TRUE,
    moet_wachtwoord_wijzigen BOOLEAN NOT NULL DEFAULT FALSE, sessie_versie INTEGER NOT NULL DEFAULT 1,
    aangemaakt_op TIMESTAMPTZ NOT NULL DEFAULT NOW(), laatst_ingelogd_op TIMESTAMPTZ, wachtwoord_gewijzigd_op TIMESTAMPTZ,
    totp_secret TEXT, totp_actief BOOLEAN NOT NULL DEFAULT FALSE)`)
  await pool.query(`CREATE TABLE IF NOT EXISTS login_pogingen (id BIGSERIAL PRIMARY KEY, sleutel VARCHAR(300) NOT NULL,
    tijdstip TIMESTAMPTZ NOT NULL DEFAULT NOW(), gelukt BOOLEAN NOT NULL DEFAULT FALSE)`)
  await pool.query(`CREATE TABLE IF NOT EXISTS login_log (id BIGSERIAL PRIMARY KEY, gebruiker_id INTEGER, gebruikersnaam VARCHAR(100),
    ip VARCHAR(64), user_agent VARCHAR(500), apparaat_id VARCHAR(64), gelukt BOOLEAN NOT NULL DEFAULT FALSE, reden VARCHAR(60),
    tijdstip TIMESTAMPTZ NOT NULL DEFAULT NOW())`)
  wisSessieCache()
}

before(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;')
  const dir = join(__dirname, '..', 'db')
  await pool.query(readFileSync(join(dir, 'schema.sql'), 'utf8'))
  for (const bestand of ['moneybird.sql', 'klantportaal.sql', 'projectbeheer.sql']) {
    await pool.query(readFileSync(join(dir, bestand), 'utf8')).catch(err => console.error('[test] schema', bestand, err.message))
  }
})
after(async () => { await pool.end() })
beforeEach(() => {
  process.env.ADMIN_USER = 'Ahmet'
  process.env.ADMIN_PASS = ENV_WW
  delete process.env.ADMIN_PASS_HASH
  zetTestSessie(null)
  zetTestKlant(null)
})

/* ── Pure helpers ─────────────────────────────────────────────────────── */

test('rate limit: 5 fouten binnen 15 min → 15 min blokkade; succes wist de teller', () => {
  const nu = Date.now()
  const f = (minGeleden: number, gelukt = false) => ({ tijdstip: new Date(nu - minGeleden * 60_000), gelukt })
  assert.equal(berekenBlokkade([f(4), f(3), f(2), f(1)], 5, nu), null)
  const b = berekenBlokkade([f(5), f(4), f(3), f(2), f(1)], 5, nu)
  assert.ok(b && b.getTime() === nu - 60_000 + 15 * 60_000, 'blokkade tot 15 min na de 5e fout')
  assert.equal(berekenBlokkade([f(5), f(4), f(3), f(2), f(1, true)], 5, nu), null, 'gelukte login wist de teller')
  // Spreiding over meer dan 15 minuten: geen blokkade
  assert.equal(berekenBlokkade([f(29), f(25), f(20), f(16), f(1)], 5, nu), null)
  // Blokkade verloopt
  assert.equal(berekenBlokkade([f(20), f(19), f(18), f(17), f(16)], 5, nu), null)
})

test('rollen: onbekende rol wordt nooit eigenaar; meekijk mag alleen lezen', () => {
  assert.equal(normaliseerRol(undefined), 'eigenaar') // oude sessie
  assert.equal(normaliseerRol('admin'), 'meekijk')
  assert.equal(meekijkMag('/klanten', 'GET'), true)
  assert.equal(meekijkMag('/api/klanten/1', 'PATCH'), false)
  assert.equal(meekijkMag('/klanten/nieuw', 'POST'), false) // server action
  assert.equal(meekijkMag('/instellingen', 'GET'), false)
  assert.equal(meekijkMag('/instellingen/gebruikers', 'GET'), false)
  assert.equal(meekijkMag('/api/gebruikers', 'GET'), false)
  assert.equal(meekijkMag('/api/auth/wachtwoord', 'POST'), true)
  assert.equal(meekijkMag('/api/auth/logout', 'POST'), true)
})

test('csrf, open redirect en geheimen vergelijken', () => {
  const h = (o: Record<string, string>) => new Headers({ host: 'crm.example.nl', ...o })
  assert.equal(zelfdeHerkomst(h({ origin: 'https://crm.example.nl' }), 'crm.example.nl'), true)
  assert.equal(zelfdeHerkomst(h({ origin: 'https://evil.example' }), 'crm.example.nl'), false)
  assert.equal(zelfdeHerkomst(h({ origin: 'null' }), 'crm.example.nl'), false)
  assert.equal(zelfdeHerkomst(h({ referer: 'https://evil.example/x' }), 'crm.example.nl'), false)
  assert.equal(zelfdeHerkomst(h({}), 'crm.example.nl'), true)
  assert.equal(veiligPad('/klanten/1'), '/klanten/1')
  for (const slecht of ['//evil.com', '/\\evil.com', 'https://evil.com', 'javascript:alert(1)', '/a\nb']) assert.equal(veiligPad(slecht), '/')
  assert.equal(gelijkGeheim('abc', 'abc'), true)
  assert.equal(gelijkGeheim('abc', 'abd'), false)
  assert.equal(gelijkGeheim('', ''), false)
})

/* ── Login-migratie ──────────────────────────────────────────────────── */

test('migratie: lege tabel + juiste env-login → eigenaar aangemaakt (bcrypt cost 12), sessie met gebruiker_id', async () => {
  await leegTabellen()
  const res = await login(loginReq('Ahmet', ENV_WW, { ip: nieuwIp() }))
  assert.equal(res.status, 303)
  assert.equal(new URL(res.headers.get('location')!).pathname, '/')
  const { rows } = await pool.query('SELECT * FROM gebruikers')
  assert.equal(rows.length, 1)
  assert.equal(rows[0].gebruikersnaam, ADMIN)
  assert.equal(rows[0].rol, 'eigenaar')
  assert.match(rows[0].wachtwoord_hash, /^\$2[aby]\$12\$/)
  assert.ok(await bcrypt.compare(ENV_WW, rows[0].wachtwoord_hash))
  const sessie = await leesSessieToken(cookieUit(res, SESSIE_COOKIE))
  assert.equal(sessie?.gebruiker_id, rows[0].id)
  assert.equal(sessie?.rol, 'eigenaar')
  assert.ok(cookieUit(res, APPARAAT_COOKIE), 'apparaat-cookie gezet')
  const log = await pool.query('SELECT * FROM login_log')
  assert.equal(log.rows[0].reden, 'ok-gemigreerd')
})

test('migratie: lege tabel + fout wachtwoord → geen gebruiker, invalid', async () => {
  await leegTabellen()
  const res = await login(loginReq('Ahmet', 'fout-fout-fout', { ip: nieuwIp() }))
  assert.equal(new URL(res.headers.get('location')!).searchParams.get('error'), 'invalid')
  assert.equal((await pool.query('SELECT * FROM gebruikers')).rows.length, 0)
  assert.equal(cookieUit(res, SESSIE_COOKIE), null)
})

test('migratie werkt ook met ADMIN_PASS_HASH', async () => {
  await leegTabellen()
  delete process.env.ADMIN_PASS
  process.env.ADMIN_PASS_HASH = await bcrypt.hash('hash-wachtwoord-123', 4)
  const res = await login(loginReq('ahmet', 'hash-wachtwoord-123', { ip: nieuwIp() }))
  assert.equal(new URL(res.headers.get('location')!).pathname, '/')
  assert.equal((await pool.query(`SELECT * FROM gebruikers WHERE rol='eigenaar'`)).rows.length, 1)
})

test('bestaande tabel: database is leidend; env-wachtwoord werkt niet meer na een wachtwoordwijziging', async () => {
  await leegTabellen()
  await login(loginReq('Ahmet', ENV_WW, { ip: nieuwIp() }))
  const id = (await pool.query('SELECT id FROM gebruikers')).rows[0].id
  await pool.query('UPDATE gebruikers SET wachtwoord_hash = $1 WHERE id = $2', [await bcrypt.hash('nieuw-db-wachtwoord-1', 4), id])
  const oud = await login(loginReq('Ahmet', ENV_WW, { ip: nieuwIp() }))
  assert.equal(new URL(oud.headers.get('location')!).searchParams.get('error'), 'invalid', 'ADMIN_PASS werkt niet meer')
  const nieuw = await login(loginReq('Ahmet', 'nieuw-db-wachtwoord-1', { ip: nieuwIp() }))
  assert.equal(new URL(nieuw.headers.get('location')!).pathname, '/')
  assert.equal((await pool.query('SELECT * FROM gebruikers')).rows.length, 1, 'geen tweede eigenaar')
})

test('noodpad: geen actieve eigenaar (alleen meekijk) → env-login werkt en maakt de eigenaar aan', async () => {
  await leegTabellen()
  await pool.query(`INSERT INTO gebruikers (gebruikersnaam, naam, wachtwoord_hash, rol) VALUES ('boekhouder', 'B', 'x', 'meekijk')`)
  const res = await login(loginReq('Ahmet', ENV_WW, { ip: nieuwIp() }))
  assert.equal(new URL(res.headers.get('location')!).pathname, '/')
  assert.equal((await pool.query(`SELECT * FROM gebruikers WHERE rol='eigenaar' AND actief`)).rows.length, 1)
})

test('met een actieve eigenaar werkt een andere env-gebruikersnaam niet', async () => {
  await leegTabellen()
  await login(loginReq('Ahmet', ENV_WW, { ip: nieuwIp() }))
  process.env.ADMIN_USER = 'iemandanders'
  const res = await login(loginReq('iemandanders', ENV_WW, { ip: nieuwIp() }))
  assert.equal(new URL(res.headers.get('location')!).searchParams.get('error'), 'invalid')
})

/* ── Rate limit in de database ───────────────────────────────────────── */

test('rate limit: na 5 fouten op een gebruikersnaam is ook het juiste wachtwoord geblokkeerd (nieuw apparaat)', async () => {
  await leegTabellen()
  await login(loginReq('Ahmet', ENV_WW, { ip: nieuwIp() })) // migratie
  for (let i = 0; i < LIMIET_GEBRUIKER; i++) await login(loginReq('Ahmet', 'fout-' + i, { ip: nieuwIp() }))
  const res = await login(loginReq('Ahmet', ENV_WW, { ip: nieuwIp() }))
  assert.equal(new URL(res.headers.get('location')!).searchParams.get('error'), 'locked')
  const log = await pool.query(`SELECT reden FROM login_log ORDER BY id DESC LIMIT 1`)
  assert.equal(log.rows[0].reden, 'geblokkeerd-gebruiker')
})

test('rate limit: een bekend apparaat van Ahmet wordt niet buitengesloten door aanvallers op zijn gebruikersnaam', async () => {
  await leegTabellen()
  const eerste = await login(loginReq('Ahmet', ENV_WW, { ip: nieuwIp() }))
  const apparaat = cookieUit(eerste, APPARAAT_COOKIE)!
  for (let i = 0; i < LIMIET_GEBRUIKER + 2; i++) await login(loginReq('Ahmet', 'fout-' + i, { ip: nieuwIp() }))
  const res = await login(loginReq('Ahmet', ENV_WW, { ip: nieuwIp(), apparaat }))
  assert.equal(new URL(res.headers.get('location')!).pathname, '/')
})

test('rate limit: 20 fouten vanaf één IP → dat IP geblokkeerd', async () => {
  await leegTabellen()
  await login(loginReq('Ahmet', ENV_WW, { ip: nieuwIp() }))
  const ip = nieuwIp()
  for (let i = 0; i < 20; i++) await login(loginReq('naam' + i, 'fout', { ip }))
  const res = await login(loginReq('Ahmet', ENV_WW, { ip }))
  assert.equal(new URL(res.headers.get('location')!).searchParams.get('error'), 'locked')
  const ander = await login(loginReq('Ahmet', ENV_WW, { ip: nieuwIp() }))
  assert.equal(new URL(ander.headers.get('location')!).pathname, '/', 'ander IP werkt gewoon')
})

test('rate limit klantportaal: 20 foute links vanaf één IP → geblokkeerd', async () => {
  await leegTabellen()
  const ip = nieuwIp()
  const req = (token: string) => new NextRequest(`http://localhost/api/klant/login?token=${token}`, { headers: { 'x-real-ip': ip } })
  for (let i = 0; i < 20; i++) await klantLogin(req('onzin' + i))
  const n = (await pool.query(`SELECT COUNT(*)::int AS n FROM login_pogingen WHERE sleutel = $1 AND NOT gelukt`, ['klant-ip:' + ip])).rows[0].n
  assert.equal(n, 20)
  await klantLogin(req('nogeen'))
  const na = (await pool.query(`SELECT COUNT(*)::int AS n FROM login_pogingen WHERE sleutel = $1`, ['klant-ip:' + ip])).rows[0].n
  assert.equal(na, 20, 'geblokkeerd: token wordt niet eens meer gecontroleerd')
})

/* ── Gebruikersbeheer, startwachtwoord, sessie-intrekking ────────────── */

async function eigenaarSessie() {
  const r = (await pool.query(`SELECT * FROM gebruikers WHERE rol='eigenaar' LIMIT 1`)).rows[0]
  return { loggedIn: true, user: r.gebruikersnaam, rol: 'eigenaar' as const, gebruiker_id: r.id, sessie_versie: r.sessie_versie }
}
const jsonReq = (url: string, method: string, body: unknown, cookie?: string) => new NextRequest(url, {
  method, body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
})
const ctx = (id: number) => ({ params: Promise.resolve({ id: String(id) }) })

test('gebruikersbeheer: meekijk aanmaken met eenmalig startwachtwoord, verplicht wijzigen, deactiveren', async () => {
  await leegTabellen()
  await login(loginReq('Ahmet', ENV_WW, { ip: nieuwIp() }))

  // Zonder sessie 401, als meekijk 403
  assert.equal((await gebruikersLijst()).status, 401)
  zetTestSessie({ loggedIn: true, user: 'x', rol: 'meekijk' })
  assert.equal((await gebruikerAanmaken(jsonReq('http://localhost/api/gebruikers', 'POST', { gebruikersnaam: 'b', naam: 'b', rol: 'meekijk' }))).status, 403)

  zetTestSessie(await eigenaarSessie())
  const res = await gebruikerAanmaken(jsonReq('http://localhost/api/gebruikers', 'POST', { gebruikersnaam: 'Boekhouder', naam: 'De Boekhouder', rol: 'meekijk' }))
  assert.equal(res.status, 200)
  const d = await res.json()
  assert.equal(d.gebruiker.gebruikersnaam, 'boekhouder')
  assert.equal(d.gebruiker.rol, 'meekijk')
  assert.ok(typeof d.startwachtwoord === 'string' && d.startwachtwoord.length >= 12)
  assert.equal(JSON.stringify(await (await gebruikersLijst()).json()).includes('wachtwoord_hash'), false, 'nooit de hash naar de client')
  // Ongeldige rol
  assert.equal((await gebruikerAanmaken(jsonReq('http://localhost/api/gebruikers', 'POST', { gebruikersnaam: 'x1x', naam: 'x', rol: 'admin' }))).status, 400)

  // Eerste login → naar /wachtwoord, JWT met wijzigen
  const l = await login(loginReq('boekhouder', d.startwachtwoord, { ip: nieuwIp() }))
  assert.equal(new URL(l.headers.get('location')!).pathname, '/wachtwoord')
  const token = cookieUit(l, SESSIE_COOKIE)!
  // Proxy: zolang het startwachtwoord geldt, alleen /wachtwoord
  const p1 = await proxy(new NextRequest('http://localhost/klanten', { headers: { cookie: `${SESSIE_COOKIE}=${token}` } }))
  assert.equal(new URL(p1.headers.get('location')!).pathname, '/wachtwoord')

  // Wachtwoord wijzigen: te kort → 400, goed → 200 en nieuwe sessie zonder "wijzigen"
  const gid = d.gebruiker.id
  zetTestSessie({ loggedIn: true, user: 'boekhouder', rol: 'meekijk', gebruiker_id: gid, sessie_versie: 1, wijzigen: true })
  assert.equal((await wachtwoordWijzigen(jsonReq('http://localhost/api/auth/wachtwoord', 'POST', { huidig: d.startwachtwoord, nieuw: 'kort', herhaal: 'kort' }))).status, 400)
  assert.equal((await wachtwoordWijzigen(jsonReq('http://localhost/api/auth/wachtwoord', 'POST', { huidig: 'fout', nieuw: 'een-lang-genoeg-wachtwoord', herhaal: 'een-lang-genoeg-wachtwoord' }))).status, 400)
  const w = await wachtwoordWijzigen(jsonReq('http://localhost/api/auth/wachtwoord', 'POST', { huidig: d.startwachtwoord, nieuw: 'een-lang-genoeg-wachtwoord', herhaal: 'een-lang-genoeg-wachtwoord' }))
  assert.equal(w.status, 200)
  const nieuweToken = cookieUit(w, SESSIE_COOKIE)!
  assert.equal((await leesSessieToken(nieuweToken))?.wijzigen, false)
  // De oude sessie (versie 1) is vervallen
  const oud = await proxy(new NextRequest('http://localhost/api/klanten', { headers: { cookie: `${SESSIE_COOKIE}=${token}` } }))
  assert.equal(oud.status, 401)
  const ok = await proxy(new NextRequest('http://localhost/klanten', { headers: { cookie: `${SESSIE_COOKIE}=${nieuweToken}` } }))
  assert.equal(ok.headers.get('location'), null, 'nieuwe sessie werkt')

  // Deactiveren → sessie direct ongeldig, inloggen kan niet meer
  zetTestSessie(await eigenaarSessie())
  assert.equal((await gebruikerWijzigen(jsonReq('http://localhost/x', 'PATCH', { actie: 'deactiveren' }), ctx(gid))).status, 200)
  const na = await proxy(new NextRequest('http://localhost/api/klanten', { headers: { cookie: `${SESSIE_COOKIE}=${nieuweToken}` } }))
  assert.equal(na.status, 401)
  const l2 = await login(loginReq('boekhouder', 'een-lang-genoeg-wachtwoord', { ip: nieuwIp() }))
  assert.equal(new URL(l2.headers.get('location')!).searchParams.get('error'), 'invalid')
  assert.equal((await pool.query(`SELECT reden FROM login_log ORDER BY id DESC LIMIT 1`)).rows[0].reden, 'inactief')

  // Nieuw startwachtwoord → oude wachtwoord werkt niet meer
  await gebruikerWijzigen(jsonReq('http://localhost/x', 'PATCH', { actie: 'activeren' }), ctx(gid))
  const nw = await (await gebruikerWijzigen(jsonReq('http://localhost/x', 'PATCH', { actie: 'nieuw-wachtwoord' }), ctx(gid))).json()
  assert.ok(nw.startwachtwoord)
  const l3 = await login(loginReq('boekhouder', 'een-lang-genoeg-wachtwoord', { ip: nieuwIp() }))
  assert.equal(new URL(l3.headers.get('location')!).searchParams.get('error'), 'invalid')
})

test('de eigenaar kan zichzelf niet deactiveren (Ahmet wordt nooit buitengesloten)', async () => {
  await leegTabellen()
  await login(loginReq('Ahmet', ENV_WW, { ip: nieuwIp() }))
  const s = await eigenaarSessie()
  zetTestSessie(s)
  const res = await gebruikerWijzigen(jsonReq('http://localhost/x', 'PATCH', { actie: 'deactiveren' }), ctx(s.gebruiker_id))
  assert.equal(res.status, 400)
  // Ook met een oude sessie zonder gebruiker_id: de laatste actieve eigenaar blijft
  zetTestSessie({ loggedIn: true, user: 'ahmet', rol: 'eigenaar' })
  assert.equal((await gebruikerWijzigen(jsonReq('http://localhost/x', 'PATCH', { actie: 'deactiveren' }), ctx(s.gebruiker_id))).status, 400)
  assert.equal((await pool.query(`SELECT actief FROM gebruikers WHERE id = $1`, [s.gebruiker_id])).rows[0].actief, true)
})

/* ── Proxy: meekijk, oude sessies, CSRF ──────────────────────────────── */

test('proxy: meekijk kan alles lezen maar niets wijzigen (ook geen server actions), en niet in Instellingen', async () => {
  await leegTabellen()
  const { rows } = await pool.query(`INSERT INTO gebruikers (gebruikersnaam, naam, wachtwoord_hash, rol) VALUES ('mk', 'Meekijk', 'x', 'meekijk') RETURNING id`)
  const token = await maakSessieToken({ loggedIn: true, user: 'mk', rol: 'meekijk', gebruiker_id: rows[0].id, sessie_versie: 1 })
  const req = (pad: string, method = 'GET', extra: Record<string, string> = {}) =>
    new NextRequest('http://localhost' + pad, { method, headers: { cookie: `${SESSIE_COOKIE}=${token}`, origin: 'http://localhost', ...extra } })

  for (const pad of ['/', '/klanten', '/facturen/3', '/api/producten', '/cijfers']) {
    const r = await proxy(req(pad))
    assert.equal(r.headers.get('location'), null, `${pad} leesbaar`)
    assert.notEqual(r.status, 403, `${pad} leesbaar`)
  }
  for (const [pad, method] of [
    ['/api/klanten/1', 'PATCH'], ['/api/klanten/1', 'DELETE'], ['/api/facturen/1/versturen', 'POST'],
    ['/api/offertes/1', 'PATCH'], ['/klanten/nieuw', 'POST'], ['/api/producten', 'POST'], ['/api/agenda/1', 'PUT'],
    ['/api/klant/sessie-aanmaken', 'POST'], ['/api/gebruikers', 'GET'], ['/api/instellingen/omslag', 'GET'],
  ] as const) {
    const r = await proxy(req(pad, method))
    assert.equal(r.status, 403, `${method} ${pad} geweigerd`)
  }
  const inst = await proxy(req('/instellingen/gebruikers'))
  assert.equal(new URL(inst.headers.get('location')!).pathname, '/')
  // Eigen wachtwoord wijzigen en uitloggen mag wel
  assert.notEqual((await proxy(req('/api/auth/wachtwoord', 'POST'))).status, 403)
})

test('proxy: oude sessie zonder gebruiker_id blijft werken als eigenaar (tot hij verloopt)', async () => {
  await leegTabellen()
  const token = await maakSessieToken({ loggedIn: true, user: 'ahmet' })
  const r = await proxy(new NextRequest('http://localhost/api/klanten/1', { method: 'PATCH', headers: { cookie: `${SESSIE_COOKIE}=${token}`, origin: 'http://localhost' } }))
  assert.equal(r.status, 200)
  const v = await proxy(new NextRequest('http://localhost/instellingen', { headers: { cookie: `${SESSIE_COOKIE}=${token}` } }))
  assert.equal(v.headers.get('location'), null)
})

test('database-storing: eigenaar fail-open, meekijk fail-closed; versie-mismatch weigert altijd', async () => {
  const storing = async () => { throw new Error('Neon onbereikbaar') }
  const eig = await maakSessieToken({ loggedIn: true, user: 'ahmet', rol: 'eigenaar', gebruiker_id: 1, sessie_versie: 3 })
  const mk = await maakSessieToken({ loggedIn: true, user: 'mk', rol: 'meekijk', gebruiker_id: 2, sessie_versie: 1 })
  assert.equal((await controleerSessieToken(eig, storing))?.rol, 'eigenaar')
  assert.equal(await controleerSessieToken(mk, storing), null)
  // Database bereikbaar, maar versie verhoogd (wachtwoord gewijzigd/gedeactiveerd): eigenaar wordt geweigerd
  const status = async () => ({ actief: true, sessie_versie: 4, rol: 'eigenaar', naam: 'A', moet_wachtwoord_wijzigen: false })
  assert.equal(await controleerSessieToken(eig, status), null)
  const inactief = async () => ({ actief: false, sessie_versie: 3, rol: 'eigenaar', naam: 'A', moet_wachtwoord_wijzigen: false })
  assert.equal(await controleerSessieToken(eig, inactief), null)
  // Vervalste JWT helpt ook bij een storing niet
  assert.equal(await controleerSessieToken(eig.slice(0, -3) + 'abc', storing), null)
})

test('proxy: vervalste of verlopen token → 401; API-pad met .png slaat de controle niet over', async () => {
  const vals = (await maakSessieToken({ loggedIn: true, user: 'ahmet' })).slice(0, -3) + 'abc'
  assert.equal((await proxy(new NextRequest('http://localhost/api/klanten', { headers: { cookie: `${SESSIE_COOKIE}=${vals}` } }))).status, 401)
  assert.equal((await proxy(new NextRequest('http://localhost/api/klussen/5.png'))).status, 401)
})

test('proxy: CSRF — POST vanaf een andere site → 403, webhooks/bot uitgezonderd', async () => {
  const token = await maakSessieToken({ loggedIn: true, user: 'ahmet' })
  const r = await proxy(new NextRequest('http://localhost/api/klanten/1', { method: 'DELETE', headers: { cookie: `${SESSIE_COOKIE}=${token}`, origin: 'https://evil.example' } }))
  assert.equal(r.status, 403)
  const l = await proxy(new NextRequest('http://localhost/api/auth/login', { method: 'POST', headers: { origin: 'https://evil.example' } }))
  assert.equal(l.status, 403, 'login-CSRF')
  const w = await proxy(new NextRequest('http://localhost/api/webhooks/rabo', { method: 'POST', headers: { origin: 'https://rabobank.example' } }))
  assert.notEqual(w.status, 403)
})

/* ── Alle admin-routes: zonder sessie 401 ────────────────────────────── */

const PUBLIEK = [
  /^auth\/(login|logout)\//, /^webhooks\//, /^moneybird\/webhook\//, /^cron\//, /^bot\//, /^csp-report\//,
  /^offertes\/accepteren\//, /^offertes\/geopend\//, /^afspraken\/accepteren\//, /^betalen\//, /^klant\/login\//,
  /^bestanden\//, // eigen controle (sessie, klant of ondertekende link): 404 zonder
]

function routeBestanden(dir: string): string[] {
  const uit: string[] = []
  for (const naam of readdirSync(dir)) {
    const p = join(dir, naam)
    if (statSync(p).isDirectory()) uit.push(...routeBestanden(p))
    else if (naam === 'route.ts') uit.push(p)
  }
  return uit
}

test('elke beheer-route geeft zonder sessie 401/403 (en geen data)', async () => {
  const basis = join(__dirname, '..', 'app', 'api')
  const fouten: string[] = []
  let getest = 0
  for (const bestand of routeBestanden(basis)) {
    const rel = relative(basis, bestand).replace(/\\/g, '/')
    if (PUBLIEK.some(r => r.test(rel))) continue
    const mod = await import(bestand)
    for (const m of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
      if (typeof mod[m] !== 'function') continue
      const req = new NextRequest('http://localhost/api/' + rel.replace('/route.ts', '').replace(/\[[^\]]+\]/g, '1'), {
        method: m, ...(m === 'GET' ? {} : { body: '{}', headers: { 'content-type': 'application/json' } }),
      })
      let status: number
      try {
        const res = await mod[m](req, { params: Promise.resolve({ id: '1', token: 'x'.repeat(64) }) })
        status = res.status
      } catch (err: any) {
        status = -1
        fouten.push(`${m} ${rel}: gooit ${err?.message}`)
        continue
      }
      getest++
      if (status !== 401 && status !== 403) fouten.push(`${m} ${rel}: ${status}`)
    }
  }
  assert.ok(getest > 100, `genoeg routes getest (${getest})`)
  assert.deepEqual(fouten, [])
})

/* ── IDOR klantportaal ───────────────────────────────────────────────── */

test('IDOR: een klant ziet of wijzigt nooit gegevens van een andere klant', async () => {
  const k1 = (await pool.query(`INSERT INTO klanten (naam, email, type) VALUES ('Klant Een', 'een@example.invalid', 'particulier') RETURNING id`)).rows[0].id
  const k2 = (await pool.query(`INSERT INTO klanten (naam, email, type) VALUES ('Klant Twee', 'twee@example.invalid', 'particulier') RETURNING id`)).rows[0].id
  const klus2 = (await pool.query(`INSERT INTO klussen (klant_id, type_werk, status) VALUES ($1, 'Laadpaal', 'gepland') RETURNING id`, [k2])).rows[0].id
  await pool.query(`ALTER TABLE facturen ADD COLUMN IF NOT EXISTS betaal_token VARCHAR(64)`)
  const fac2 = (await pool.query(
    `INSERT INTO facturen (klant_id, klus_id, factuurnummer, factuurdatum, status, regels) VALUES ($1, $2, 'F26999', CURRENT_DATE, 'verstuurd', '[]') RETURNING id`, [k2, klus2],
  )).rows[0].id
  const off2 = (await pool.query(
    `INSERT INTO offertes (offertenummer, klant_id, klus_id, datum, status, regels) VALUES (99001, $1, $2, CURRENT_DATE, 'verstuurd', '[]') RETURNING id`, [k2, klus2],
  )).rows[0].id

  zetTestKlant(k1) // ingelogd als klant 1
  const { GET: factuurPdf } = await import('@/app/api/facturen/[id]/pdf/route')
  const { GET: offertePdf } = await import('@/app/api/offertes/[id]/pdf/route')
  const { POST: betaalLink } = await import('@/app/api/facturen/[id]/betaal-link/route')
  const { POST: meerwerk } = await import('@/app/api/klant/meerwerk/accepteren/route')
  const { POST: tekenen } = await import('@/app/api/klant/rapport/tekenen/route')
  const leeg = new NextRequest('http://localhost/x')

  assert.equal((await factuurPdf(leeg, ctx(fac2))).status, 404, 'factuur-pdf van klant 2')
  assert.equal((await offertePdf(leeg, ctx(off2))).status, 404, 'offerte-pdf van klant 2')
  const bl = await betaalLink(new NextRequest('http://localhost/x', { method: 'POST' }), ctx(fac2))
  assert.ok([403, 404].includes(bl.status), 'betaallink van klant 2')

  const mw2 = (await pool.query(`INSERT INTO project_meerwerk (klus_id, omschrijving, bedrag) VALUES ($1, 'Extra groep', 100) RETURNING id`, [klus2])).rows[0].id
  const rap2 = (await pool.query(`INSERT INTO opleveringsrapporten (klus_id, klant_id) VALUES ($1, $2) RETURNING id`, [klus2, k2])).rows[0].id
  const mr = await meerwerk(jsonReq('http://localhost/x', 'POST', { meerwerk_id: mw2, naam: 'Klant Een' }))
  assert.equal(mr.status, 404, `meerwerk van klant 2 accepteren (${mr.status})`)
  const png = 'data:image/png;base64,' + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]).toString('base64')
  const tr = await tekenen(jsonReq('http://localhost/x', 'POST', { rapport_id: rap2, handtekening: png }))
  assert.equal(tr.status, 404, `rapport van klant 2 tekenen (${tr.status})`)
  const db = await pool.query(`SELECT (SELECT status FROM project_meerwerk WHERE id=$1) AS mw, (SELECT handtekening_klant FROM opleveringsrapporten WHERE id=$2) AS h`, [mw2, rap2])
  assert.equal(db.rows[0].mw, 'voorgesteld')
  assert.equal(db.rows[0].h, null)

  // Zonder klantsessie: 401
  zetTestKlant(null)
  assert.equal((await factuurPdf(leeg, ctx(fac2))).status, 401)
  // Klant 2 zelf mag wel
  zetTestKlant(k2)
  assert.equal((await factuurPdf(leeg, ctx(fac2))).status, 200)
})
