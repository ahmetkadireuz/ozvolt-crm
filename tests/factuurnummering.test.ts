/* ============================================================
   Tests voor PR #71: factuurnummering + keuzes van Ahmet.
   Draait tegen een WEGWERP-Postgres (nooit productie), zonder Moneybird,
   Rabo, Tikkie of echte mail (Moneybird-env leeg, mail gemockt).

   Starten (voorbeeld, zie tests/README.md):
     TEST_DATABASE_URL=postgres://postgres@localhost:54329/postgres \
     TSX_TSCONFIG_PATH=tests/tsconfig.json NODE_PATH=<map met pg> \
     npx tsx --test tests/factuurnummering.test.ts
   ============================================================ */
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NextRequest } from 'next/server'

delete process.env.MONEYBIRD_API_TOKEN
delete process.env.MONEYBIRD_ADMIN_ID
delete process.env.RABO_SMARTPAY_REFRESH_TOKEN
delete process.env.TIKKIE_API_KEY
process.env.BETAAL_PROVIDER = 'overschrijving'

import { pool, sql } from '@/lib/db'
import { verzonden } from '@/lib/mail'
import {
  ensureFactuurKolommen, maakFactuur, splitsInVoorschot, zorgVoorUniekeNummerIndex, huidigJaarNL,
} from '@/lib/facturen'
import { maakDefinitief } from '@/lib/factuur-definitief'
import { vandaagSleutel } from '@/lib/tijd'
import { PATCH as patchFactuur, DELETE as deleteFactuur } from '@/app/api/facturen/[id]/route'
import { POST as versturen } from '@/app/api/facturen/[id]/versturen/route'
import { POST as definitiefKnop } from '@/app/api/facturen/[id]/definitief/route'

const ctx = (id: number) => ({ params: Promise.resolve({ id: String(id) }) })
const req = (body?: unknown) => new NextRequest('http://localhost/x', {
  method: 'POST', body: body === undefined ? undefined : JSON.stringify(body), headers: { 'Content-Type': 'application/json' },
})
const yy = String(huidigJaarNL()).slice(-2)
const regels = [{ omschrijving: 'Groepenkast vervangen', aantal: 1, prijs: 1000, btw: 21 }]
let klantId = 0
let klusId = 0

async function rij(id: number) { return (await sql`SELECT * FROM facturen WHERE id = ${id}`)[0] }
const datum = (v: any) => (typeof v === 'string' ? v.slice(0, 10) : new Date(v).toISOString().slice(0, 10))

before(async () => {
  const dir = join(__dirname, '..', 'db')
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;')
  await pool.query(readFileSync(join(dir, 'schema.sql'), 'utf8'))
  for (const bestand of ['moneybird.sql', 'klantportaal.sql', 'projectbeheer.sql']) {
    await pool.query(readFileSync(join(dir, bestand), 'utf8')).catch(err => console.error('[test] schema', bestand, err.message))
  }
  await pool.query(`ALTER TABLE facturen ADD COLUMN IF NOT EXISTS tikkie_token TEXT, ADD COLUMN IF NOT EXISTS tikkie_url TEXT,
    ADD COLUMN IF NOT EXISTS tikkie_betaald_op TIMESTAMPTZ, ADD COLUMN IF NOT EXISTS betaal_token VARCHAR(64),
    ADD COLUMN IF NOT EXISTS betaald_gemeld_op TIMESTAMPTZ`)
  // Bestaande (historische) facturen van dit jaar: het volgende nummer moet daarop doortellen
  const k = await pool.query(`INSERT INTO klanten (naam, email, type) VALUES ('Jansen', 'klant@example.invalid', 'particulier') RETURNING id`)
  klantId = k.rows[0].id
  const kl = await pool.query(`INSERT INTO klussen (klant_id, type_werk, status) VALUES ($1, 'Groepenkast', 'gepland') RETURNING id`, [klantId])
  klusId = kl.rows[0].id
  await ensureFactuurKolommen()
  await pool.query(`INSERT INTO facturen (factuurnummer, klant_id, klus_id, status, factuurdatum, betalingstermijn, regels, btw_pct)
    VALUES ($1, $2, $3, 'betaald', '2020-03-01', 14, '[]', 21)`, [`F${yy}004`, klantId, klusId])
  assert.equal(await zorgVoorUniekeNummerIndex(), 'bestaat')
})

after(async () => { await pool.end() })

test('opslaan van een concept (ook met bedrag) geeft geen nummer en blijft concept', async () => {
  const f = await maakFactuur({ klant_id: klantId, klus_id: klusId, regels: [], btw_pct: 21 })
  assert.equal(f.factuurnummer, null)
  const r = await patchFactuur(req({ factuurdatum: '2020-01-01', betalingstermijn: 14, regels, btw_pct: 21 }), ctx(f.id))
  assert.equal(r.status, 200)
  const na = await rij(f.id)
  assert.equal(na.factuurnummer, null)
  assert.equal(na.status, 'concept')
  assert.equal(na.moneybird_id, null)
})

test('versturen geeft het volgende nummer met de datum van vandaag (NL) en vervaldatum vanaf vandaag', async () => {
  const f = await maakFactuur({ klant_id: klantId, klus_id: klusId, regels, btw_pct: 21, betalingstermijn: 14 })
  await sql`UPDATE facturen SET factuurdatum = '2020-01-01' WHERE id = ${f.id}`
  verzonden.length = 0
  const r = await versturen(req(), ctx(f.id))
  const data = await r.json()
  assert.equal(r.status, 200, JSON.stringify(data))
  const na = await rij(f.id)
  assert.equal(na.factuurnummer, `F${yy}005`)
  assert.equal(na.status, 'verstuurd')
  assert.equal(datum(na.factuurdatum), vandaagSleutel())
  assert.equal(verzonden.length, 1)
  assert.match(verzonden[0].subject, new RegExp(`F${yy}005`))
})

test('twee gelijktijdige definitief-acties geven twee verschillende, opeenvolgende nummers', async () => {
  const a = await maakFactuur({ klant_id: klantId, klus_id: klusId, regels, btw_pct: 21 })
  const b = await maakFactuur({ klant_id: klantId, klus_id: klusId, regels, btw_pct: 21 })
  const [ra, rb] = await Promise.all([maakDefinitief(a.id), maakDefinitief(b.id)])
  const nrs = [ra.factuurnummer, rb.factuurnummer].sort()
  assert.notEqual(nrs[0], nrs[1])
  assert.deepEqual(nrs, [`F${yy}006`, `F${yy}007`])
  // Idempotent: nogmaals definitief maken houdt het nummer
  assert.equal((await maakDefinitief(a.id)).factuurnummer, ra.factuurnummer)
})

test('knop "Definitief maken" geeft nummer, datum vandaag en status verstuurd zonder te mailen', async () => {
  const f = await maakFactuur({ klant_id: klantId, klus_id: klusId, regels, btw_pct: 21 })
  verzonden.length = 0
  const r = await definitiefKnop(req(), ctx(f.id))
  assert.equal(r.status, 200)
  const na = await rij(f.id)
  assert.equal(na.factuurnummer, `F${yy}008`)
  assert.equal(na.status, 'verstuurd')
  assert.equal(datum(na.factuurdatum), vandaagSleutel())
  assert.equal(verzonden.length, 0)
})

test('50/50: eindfactuur blijft concept tot "Eindfactuur versturen", dan 7 dagen termijn en datum vandaag', async () => {
  const f = await maakFactuur({ klant_id: klantId, klus_id: klusId, regels, btw_pct: 21 })
  const s = await splitsInVoorschot(f.id)
  const eindId = s.eindId as number
  // Eindfactuur eerst versturen kan niet: voorschot is nog concept
  const vroeg = await versturen(req(), ctx(eindId))
  assert.equal(vroeg.status, 409)
  assert.equal((await rij(eindId)).factuurnummer, null)

  // Voorschot versturen: de eindfactuur gaat NIET mee
  assert.equal((await versturen(req(), ctx(f.id))).status, 200)
  const v = await rij(f.id)
  assert.equal(v.status, 'verstuurd')
  let e = await rij(eindId)
  assert.equal(e.status, 'concept')
  assert.equal(e.factuurnummer, null)
  // De aftrekregel op de eindfactuur noemt wel het voorschotnummer
  assert.ok(e.regels.some((r: any) => String(r.omschrijving).includes(v.factuurnummer)))

  // Ook een statuswijziging op het voorschot opent de eindfactuur niet
  await patchFactuur(req({ status: 'betaald' }), ctx(f.id))
  assert.equal((await rij(eindId)).status, 'concept')

  // Bij oplevering: "Eindfactuur versturen"
  await sql`UPDATE facturen SET factuurdatum = '2020-01-01', betalingstermijn = 30 WHERE id = ${eindId}`
  const r = await versturen(req(), ctx(eindId))
  assert.equal(r.status, 200, JSON.stringify(await r.clone().json()))
  e = await rij(eindId)
  assert.equal(e.status, 'verstuurd')
  assert.ok(e.factuurnummer)
  assert.equal(Number(e.betalingstermijn), 7)
  assert.equal(datum(e.factuurdatum), vandaagSleutel())
})

test('verwijderen van een genummerde factuur geeft 409; een concept zonder nummer mag weg', async () => {
  const genummerd = await maakFactuur({ klant_id: klantId, klus_id: klusId, regels, btw_pct: 21 })
  await maakDefinitief(genummerd.id)
  const r = await deleteFactuur(req(), ctx(genummerd.id))
  assert.equal(r.status, 409)
  assert.ok(await rij(genummerd.id))

  // Ook een concept dat (oud) al een nummer heeft, mag niet weg
  const oudConcept = await maakFactuur({ klant_id: klantId, klus_id: klusId, regels, btw_pct: 21 })
  await sql`UPDATE facturen SET factuurnummer = 'OZVT-9999' WHERE id = ${oudConcept.id}`
  assert.equal((await deleteFactuur(req(), ctx(oudConcept.id))).status, 409)

  const concept = await maakFactuur({ klant_id: klantId, klus_id: klusId, regels, btw_pct: 21 })
  assert.equal((await deleteFactuur(req(), ctx(concept.id))).status, 200)
  assert.equal(await rij(concept.id), undefined)
})

test('testklant (naam begint met TEST) krijgt TEST-<id>, buiten de reeks', async () => {
  const k = await pool.query(`INSERT INTO klanten (naam, email, type) VALUES ('TEST Klant', 'test@example.invalid', 'particulier') RETURNING id`)
  const f = await maakFactuur({ klant_id: k.rows[0].id, klus_id: null, regels, btw_pct: 21 })
  const r = await maakDefinitief(f.id)
  assert.equal(r.factuurnummer, `TEST-${f.id}`)
})

test('unieke index: wordt niet aangemaakt als er dubbele nummers zijn (alleen gelogd)', async () => {
  await pool.query('DROP INDEX IF EXISTS ux_facturen_factuurnummer')
  await pool.query(`INSERT INTO facturen (factuurnummer, klant_id, status, factuurdatum, regels, btw_pct) VALUES ('DUBBEL-1', $1, 'betaald', '2020-01-01', '[]', 21), ('DUBBEL-1', $1, 'betaald', '2020-01-01', '[]', 21)`, [klantId])
  assert.equal(await zorgVoorUniekeNummerIndex(), 'dubbel')
  await pool.query(`DELETE FROM facturen WHERE factuurnummer = 'DUBBEL-1'`)
  assert.equal(await zorgVoorUniekeNummerIndex(), 'aangemaakt')
  assert.equal(await zorgVoorUniekeNummerIndex(), 'bestaat')
})
