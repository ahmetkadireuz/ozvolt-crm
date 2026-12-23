/* ============================================================
   Integratietest schouwing → offerte tegen een WEGWERP-Postgres (nooit productie).
   Testdata: klant "TEST Schouwing". Er wordt niets verstuurd.

     TEST_DATABASE_URL=postgres://postgres@localhost:54329/postgres \
     TSX_TSCONFIG_PATH=tests/tsconfig.json NODE_PATH=/tmp/testdeps/node_modules \
     /tmp/testdeps/node_modules/.bin/tsx --test tests/schouwing-offerte-db.test.ts
   ============================================================ */
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NextRequest } from 'next/server'

import { pool, sql } from '@/lib/db'
import { PATCH as patchDossier } from '@/app/api/klussen/[id]/dossier/route'
import { GET as getVoorstel, POST as maakOfferte } from '@/app/api/klussen/[id]/schouwing-offerte/route'
import { ensureDossierTabellen, haalDossier } from '@/lib/project-dossier'
import { kanOfferteUitSchouwing, klussenVoorOfferteUitSchouwing } from '@/lib/schouwing-offerte-server'
import { ensurePakkettenTabellen } from '@/lib/pakketten'
import { bewaarInkoopInRegels, regelVoorKlant } from '@/lib/producten-shared'
import { projectbordData } from '@/lib/projectbord'

const ctx = (id: number) => ({ params: Promise.resolve({ id: String(id) }) })
const req = (method: string, body?: unknown) => new NextRequest('http://localhost/x', {
  method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'Content-Type': 'application/json' },
})
let klusId = 0
let oudKlusId = 0

before(async () => {
  const dir = join(__dirname, '..', 'db')
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;')
  await pool.query(readFileSync(join(dir, 'schema.sql'), 'utf8'))
  for (const bestand of ['moneybird.sql', 'klantportaal.sql', 'projectbeheer.sql']) {
    await pool.query(readFileSync(join(dir, bestand), 'utf8')).catch(err => console.error('[test] schema', bestand, err.message))
  }
  const k = await pool.query(`INSERT INTO klanten (naam, email, type) VALUES ('TEST Schouwing', 'test@example.invalid', 'particulier') RETURNING id`)
  klusId = (await pool.query(`INSERT INTO klussen (klant_id, type_werk, status) VALUES ($1, 'Laadpaal', 'nieuw') RETURNING id`, [k.rows[0].id])).rows[0].id
  oudKlusId = (await pool.query(`INSERT INTO klussen (klant_id, type_werk, status) VALUES ($1, 'Laadpaal', 'nieuw') RETURNING id`, [k.rows[0].id])).rows[0].id
  await ensurePakkettenTabellen()
  await ensureDossierTabellen()
  // Oude schouwing: alleen vrije tekst
  await sql`INSERT INTO project_dossier (klus_id, schouwing) VALUES (${oudKlusId}, ${JSON.stringify({ aansluiting: '3-fase, 3×25A', plek: 'Oprit' })}::jsonb)`
  // Producten voor doorvoeren (graafwerk bewust niet: vrije regel zonder prijs)
  await sql`INSERT INTO producten (categorie, merk, model, omschrijving, verkoopprijs_ex, inkoopprijs_ex, btw_pct, actief)
            VALUES ('materiaal', 'Divers', 'Kernboring', 'Doorvoer / kernboring', 45, 20, 21, TRUE)`
})

after(async () => { await pool.end() })

test('oude schouwing toont gewoon; geen vaste velden, geen knop', async () => {
  const d = await haalDossier(oudKlusId)
  assert.equal(d.schouwing.plek, 'Oprit')
  assert.deepEqual(d.schouwing_vast, {})
  assert.equal(await kanOfferteUitSchouwing(oudKlusId), false)
})

test('vaste velden opslaan naast de vrije tekst (ook bij een oude schouwing)', async () => {
  let r = await patchDossier(req('PATCH', { schouwing: { kabelroute: 'via kruipruimte' } }), ctx(klusId))
  assert.equal(r.status, 200)
  for (const wijziging of [{ aansluiting: '1-fase' }, { vermogen: '11' }, { kabellengte: '12,5' }, { doorvoeren: 2 }, { graafwerk: '3' }, { vrije_plekken: 0 }, { aardlek: 'deels' }]) {
    r = await patchDossier(req('PATCH', { schouwing_vast: wijziging }), ctx(klusId))
    assert.equal(r.status, 200, JSON.stringify(await r.clone().json()))
  }
  // Ongeldige waarde: genegeerd; 'vast' als vrije tekst: genegeerd
  r = await patchDossier(req('PATCH', { schouwing_vast: { onzin: 1 } }), ctx(klusId))
  assert.equal(r.status, 400)
  await patchDossier(req('PATCH', { schouwing: { vast: 'kapot' } }), ctx(klusId))
  r = await patchDossier(req('PATCH', { schouwing_vast: { aansluiting: '' } }), ctx(oudKlusId))
  assert.equal(r.status, 200)
  await patchDossier(req('PATCH', { schouwing_vast: { montage: 'gevel' } }), ctx(oudKlusId))

  const d = await haalDossier(klusId)
  assert.deepEqual(d.schouwing_vast, { aansluiting: '1-fase', vermogen: '11', kabellengte: 12.5, doorvoeren: 2, graafwerk: 3, vrije_plekken: 0, aardlek: 'deels' })
  assert.equal(d.schouwing.kabelroute, 'via kruipruimte')
  const oud = await haalDossier(oudKlusId)
  assert.equal(oud.schouwing.aansluiting, '3-fase, 3×25A', 'vrije tekst blijft')
  assert.deepEqual(oud.schouwing_vast, { montage: 'gevel' })

  // Wissen
  await patchDossier(req('PATCH', { schouwing_vast: { montage: null } }), ctx(oudKlusId))
  assert.deepEqual((await haalDossier(oudKlusId)).schouwing_vast, {})
  assert.equal(await kanOfferteUitSchouwing(klusId), true)
  assert.deepEqual([...await klussenVoorOfferteUitSchouwing()], [klusId])
})

test('projectbord: actie "Offerte maken uit schouwing" zolang er geen offerte is', async () => {
  const bord = await projectbordData()
  const kaart = bord.kaarten.find(k => k.id === klusId)!
  assert.deepEqual(kaart.acties.map(a => a.label), ['Offerte maken uit schouwing'])
  assert.ok(bord.kaarten.find(k => k.id === oudKlusId)!.acties.every(a => a.label !== 'Offerte maken uit schouwing'))
})

test('voorstel: pakket via seed_sleutel, regels a t/m f', async () => {
  const r = await getVoorstel(req('GET'), ctx(klusId))
  const d = await r.json()
  assert.equal(r.status, 200)
  assert.equal(d.voorstel.pakket.naam, 'Laadpaal 11 kW')
  assert.equal(d.voorstel.pakketRegels.find((x: any) => x.eenheid === 'm').aantal, 12.5)
  assert.ok(d.voorstel.extraRegels.some((x: any) => x.sleutel === 'extra:doorvoer' && x.prijs === 45))
  assert.ok(d.voorstel.extraRegels.some((x: any) => x.sleutel === 'extra:graafwerk' && x.prijs === null))
  assert.ok(d.voorstel.extraRegels.some((x: any) => x.sleutel === 'extra:uitbreiding'))
  assert.ok(d.voorstel.waarschuwingen.includes('Klant wil 11 kW maar heeft 1-fase'))
  assert.ok(d.voorstel.uitgangspunten.some((u: any) => u.tekst === 'via kruipruimte, ca. 12,5 m'))
  assert.equal(d.stand.concept, null)
})

let offerteId = 0
test('nieuwe concept-offerte: regels met bron schouwing, pakket_ids, geen prijs = 0', async () => {
  const r = await maakOfferte(req('POST', { modus: 'nieuw', uit: ['optie:verzwaring'] }), ctx(klusId))
  const d = await r.json()
  assert.equal(r.status, 200, JSON.stringify(d))
  offerteId = d.offerteId
  const o = (await sql`SELECT * FROM offertes WHERE id = ${offerteId}`)[0]
  assert.equal(o.status, 'concept')
  assert.equal(o.klus_id, klusId)
  assert.ok(o.regels.length >= 8)
  assert.ok(o.regels.every((x: any) => x.bron === 'schouwing'))
  assert.equal(o.regels.find((x: any) => x.omschrijving.startsWith('Graafwerk')).prijs, 0)
  assert.ok(!o.uo_items.some((u: any) => u.titel === 'Verzwaring naar 3-fase'), 'uitgevinkt')
  assert.ok(o.uo_items.some((u: any) => u.titel === 'Groepenkast vervangen' && u.soort === 'optie'))
  const pakket = (await sql`SELECT id FROM offerte_pakketten WHERE seed_sleutel = 'laadpaal-11kw'`)[0]
  assert.deepEqual(o.pakket_ids, [pakket.id])
  assert.equal(await kanOfferteUitSchouwing(klusId), false, 'heeft nu een offerte')
  assert.ok((await projectbordData()).kaarten.find(k => k.id === klusId)!.acties.every(a => a.label !== 'Offerte maken uit schouwing'))
  // Interne markering nooit naar de klant
  assert.ok(o.regels.map(regelVoorKlant).every((x: any) => !('bron' in x) && !('product_id' in x)))
})

test('opslaan in de editor houdt bron schouwing (alleen die waarde)', () => {
  const uit = bewaarInkoopInRegels([{ omschrijving: 'a', bron: 'schouwing' }, { omschrijving: 'b', bron: 'iets' }], [], 'eigenaar')
  assert.deepEqual(uit.map(x => x.bron), ['schouwing', undefined])
})

test('lopend concept: nieuw zonder bevestiging geweigerd; toevoegen slaat dubbele teksten over', async () => {
  let r = await maakOfferte(req('POST', { modus: 'nieuw', uit: [] }), ctx(klusId))
  assert.equal(r.status, 409)
  const voor = (await sql`SELECT regels, uo_items FROM offertes WHERE id = ${offerteId}`)[0]
  r = await maakOfferte(req('POST', { modus: 'toevoegen', offerteId, uit: [] }), ctx(klusId))
  const d = await r.json()
  assert.equal(r.status, 200, JSON.stringify(d))
  const na = (await sql`SELECT regels, uo_items FROM offertes WHERE id = ${offerteId}`)[0]
  assert.equal(na.regels.length, voor.regels.length, 'geen dubbele regels')
  assert.equal(na.uo_items.length, voor.uo_items.length + 1, 'alleen de eerder uitgevinkte optie komt erbij')
  assert.match(d.samenvatting, /stond.*er al/)
})

test('verstuurde offerte wordt nooit aangepast; nieuwe offerte vervangt hem', async () => {
  await sql`UPDATE offertes SET status = 'gestuurd', sent_at = NOW() WHERE id = ${offerteId}`
  const voor = (await sql`SELECT regels FROM offertes WHERE id = ${offerteId}`)[0]
  let r = await maakOfferte(req('POST', { modus: 'toevoegen', offerteId, uit: [] }), ctx(klusId))
  assert.equal(r.status, 409)
  r = await maakOfferte(req('POST', { modus: 'nieuw', vervang: offerteId, uit: [] }), ctx(klusId))
  const d = await r.json()
  assert.equal(r.status, 200, JSON.stringify(d))
  const oud = (await sql`SELECT status, regels, vervangen_door_id FROM offertes WHERE id = ${offerteId}`)[0]
  assert.equal(oud.status, 'vervangen')
  assert.equal(oud.vervangen_door_id, d.offerteId)
  assert.deepEqual(oud.regels, voor.regels, 'inhoud ongewijzigd')
  assert.equal((await sql`SELECT status FROM offertes WHERE id = ${d.offerteId}`)[0].status, 'concept')
})

test('pakket verwijderd: voorstel zonder pakket, met waarschuwing', async () => {
  await sql`DELETE FROM offerte_pakketten WHERE seed_sleutel = 'laadpaal-11kw'`
  const d = await (await getVoorstel(req('GET'), ctx(klusId))).json()
  assert.equal(d.voorstel.pakket, null)
  assert.ok(d.voorstel.waarschuwingen.some((w: string) => w.includes('verwijderd of staat uit')))
  assert.ok(d.voorstel.extraRegels.some((x: any) => x.sleutel === 'extra:kabel' && x.aantal === 12.5))
  assert.ok(d.stand.concept, 'het nieuwe concept staat klaar om aan toe te voegen')
})
