/* ============================================================
   Tests voor Vandaag: Geld deze maand, Opvolgen en het projectbord.
   Draait tegen een WEGWERP-Postgres (nooit productie), zonder Moneybird.
   Zie tests/README.md:
     TEST_DATABASE_URL=postgres://postgres@localhost:54329/postgres \
     TSX_TSCONFIG_PATH=tests/tsconfig.json NODE_PATH=<map met pg> \
     npx tsx --test tests/vandaag.test.ts

   Belangrijkste bewijs: de maandcijfers van Vandaag (lib/omzet.ts) tellen per
   kwartaal exact op tot de CRM-omzet van /fiscaal (kwartaalcontrole) en van de
   bot-API /api/bot/fiscaal.
   ============================================================ */
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NextRequest } from 'next/server'

delete process.env.MONEYBIRD_API_TOKEN
delete process.env.MONEYBIRD_ADMIN_ID
process.env.BOT_API_KEY = 'test-sleutel-vandaag'
process.env.SITE_URL = 'https://portaal.example.invalid'

import { pool, sql } from '@/lib/db'
import { ensureFactuurKolommen } from '@/lib/facturen'
import { gefactureerdInMaand, huidigeMaandNL, maandBereik, rond2 } from '@/lib/omzet'
import { geldDezeMaand } from '@/lib/geld-maand'
import { crmKwartalen } from '@/lib/boekhouding-controle'
import { GET as botFiscaal } from '@/app/api/bot/fiscaal/route'
import { opvolgItems, stelUit, logOpvolging } from '@/lib/opvolgen'
import { herinneringTekst, herinneringMailto } from '@/lib/opvolgen-teksten'
import { waNummer, whatsAppLink } from '@/lib/whatsapp'
import { plusDagen, vandaagSleutel } from '@/lib/tijd'
import { projectbordData } from '@/lib/projectbord'
import { ensureDossierTabellen } from '@/lib/project-dossier'
import { ensureProjectbeheerTables } from '@/lib/projectbeheer'
import { PATCH as patchKlus } from '@/app/api/klussen/[id]/route'
import { PATCH as patchDossier } from '@/app/api/klussen/[id]/dossier/route'
import { POST as uitstellenRoute } from '@/app/api/vandaag/uitstellen/route'

const jaar = huidigeMaandNL().jaar
const twee = (n: number) => String(n).padStart(2, '0')
const regels = (ex: number) => JSON.stringify([{ omschrijving: 'Werk', aantal: 1, prijs: ex, btw: 21 }])
let klant = 0, demoKlant = 0, nr = 0
/** Verwachte omzet ex btw per maand (1-12) */
const verwacht: Record<number, number> = {}

async function factuur(p: { klant?: number; nummer?: string | null; status: string; datum: string; ex: number; soort?: string; termijn?: number; betaaldOp?: string | null; klus?: number | null }) {
  const r = await pool.query(
    `INSERT INTO facturen (factuurnummer, klant_id, klus_id, status, soort, factuurdatum, betalingstermijn, regels, btw_pct, betaald_op)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 21, $9) RETURNING id`,
    [p.nummer === undefined ? `F${++nr}` : p.nummer, p.klant ?? klant, p.klus ?? null, p.status, p.soort ?? 'normaal', p.datum,
     p.termijn ?? 14, regels(p.ex), p.betaaldOp ?? null],
  )
  return r.rows[0].id as number
}

before(async () => {
  const dir = join(__dirname, '..', 'db')
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;')
  await pool.query(readFileSync(join(dir, 'schema.sql'), 'utf8'))
  for (const bestand of ['moneybird.sql', 'klantportaal.sql', 'projectbeheer.sql', 'inkoop.sql']) {
    await pool.query(readFileSync(join(dir, bestand), 'utf8')).catch(err => console.error('[test] schema', bestand, err.message))
  }
  await ensureFactuurKolommen()
  await Promise.all([ensureDossierTabellen(), ensureProjectbeheerTables()])
  klant = (await pool.query(`INSERT INTO klanten (naam, email, telefoon, type, locatie) VALUES ('Jan Bakker', 'jan@example.invalid', '06 12345678', 'particulier', 'Culemborg') RETURNING id`)).rows[0].id
  demoKlant = (await pool.query(`INSERT INTO klanten (naam, type, is_demo) VALUES ('Demo BV', 'zakelijk', TRUE) RETURNING id`)).rows[0].id

  // Elke maand van dit jaar: één echte factuur (1000 × maand ex btw) plus dingen die NIET mogen meetellen
  for (let m = 1; m <= 12; m++) {
    const d = `${jaar}-${twee(m)}-15`
    await factuur({ status: m % 2 ? 'betaald' : 'verstuurd', datum: d, ex: 1000 * m })
    verwacht[m] = 1000 * m
    if (m % 3 === 0) {
      await factuur({ status: 'betaald', soort: 'credit', datum: `${jaar}-${twee(m)}-20`, ex: -200 }) // telt negatief
      verwacht[m] -= 200
    }
    await factuur({ status: 'vervallen', datum: d, ex: 500 })                         // vervallen: nee
    await factuur({ nummer: `TEST-${m}`, status: 'verstuurd', datum: d, ex: 700 })     // TEST-nummer: nee
    await factuur({ nummer: null, status: 'concept', datum: d, ex: 300 })             // concept: nee
    await factuur({ klant: demoKlant, status: 'betaald', datum: d, ex: 400 })         // demo-klant: nee
  }
  // Laatste dag van de maand en eerste dag van de volgende: factuurdatum is een kalenderdag
  await factuur({ status: 'verstuurd', datum: `${jaar}-03-31`, ex: 11 }); verwacht[3] += 11
  await factuur({ status: 'verstuurd', datum: `${jaar}-04-01`, ex: 13 }); verwacht[4] += 13
})

after(async () => { await pool.end() })

test('Gefactureerd per maand: alleen definitieve facturen, creditnota negatief, geen vervallen/TEST/demo/concept', async () => {
  for (let m = 1; m <= 12; m++) {
    const t = await gefactureerdInMaand(maandBereik(jaar, m))
    assert.equal(t.omzet, verwacht[m], `maand ${m}`)
  }
})

test('Maandcijfers Vandaag = /fiscaal (kwartaalcontrole CRM) = bot-API fiscaal, per kwartaal', async () => {
  const crm = await crmKwartalen(jaar)
  const res = await botFiscaal(new NextRequest(`http://localhost/api/bot/fiscaal?jaar=${jaar}`, { headers: { Authorization: `Bearer ${process.env.BOT_API_KEY}` } }))
  assert.equal(res.status, 200)
  const bot = await res.json()
  for (let q = 1; q <= 4; q++) {
    let somMaanden = 0, somBtw = 0
    for (let m = q * 3 - 2; m <= q * 3; m++) {
      const t = await gefactureerdInMaand(maandBereik(jaar, m))
      somMaanden += t.omzet; somBtw += t.btw
    }
    assert.equal(rond2(somMaanden), rond2(crm[q - 1].omzet), `Q${q} Vandaag vs /fiscaal`)
    assert.equal(rond2(somBtw), rond2(crm[q - 1].btw), `Q${q} btw Vandaag vs /fiscaal`)
    assert.equal(rond2(somMaanden), bot.btw_per_kwartaal[q - 1].omzet_ex_btw, `Q${q} Vandaag vs bot`)
  }
})

test('Geld deze maand: verschil met vorige maand, ontvangen op betaald_op (NL-maand), offertes wachten', async () => {
  // Kies december van dit jaar als "nu"
  const nu = new Date(`${jaar}-12-20T12:00:00Z`)
  // Betaald om 00:30 NL op 1 december (= 30 nov 23:30 UTC): telt in december
  await factuur({ status: 'betaald', datum: `${jaar}-11-25`, ex: 100, betaaldOp: `${jaar}-11-30T23:30:00Z` })
  // Betaald om 23:30 NL op 30 november (= 22:30 UTC): telt niet in december
  await factuur({ status: 'betaald', datum: `${jaar}-11-25`, ex: 50, betaaldOp: `${jaar}-11-30T22:30:00Z` })
  verwacht[11] += 150
  // Offertes: verstuurd en open (telt), verlopen (niet), geaccepteerd (niet), demo (niet)
  const off = (status: string, geldig: string | null, acc = false, demo = false) => pool.query(
    `INSERT INTO offertes (offertenummer, klant_id, status, datum, geldig_tot, regels, korting_pct, btw_pct, accepted_at, is_demo)
     VALUES (900, $1, $2, '${jaar}-12-01', $3, $4, 0, 21, $5, $6)`,
    [demo ? demoKlant : klant, status, geldig, regels(1000), acc ? new Date() : null, demo])
  await off('gestuurd', `${jaar + 1}-01-31`)
  await off('gestuurd', `${jaar}-12-01`)          // verlopen t.o.v. 20 dec
  await off('gestuurd', `${jaar + 1}-01-31`, true) // al geaccepteerd
  await off('gestuurd', `${jaar + 1}-01-31`, false, true)

  const g = await geldDezeMaand(nu)
  assert.equal(g.maand.maand, 12)
  assert.equal(g.gefactureerd.bedrag, verwacht[12])
  assert.equal(g.gefactureerd.vorigeMaand, verwacht[11])
  assert.equal(g.gefactureerd.verschil, rond2(verwacht[12] - verwacht[11]))
  assert.equal(g.ontvangen.aantal, 1)
  assert.equal(g.ontvangen.bedrag, 121)
  assert.equal(g.offertes.aantal, 1)
  assert.equal(g.offertes.bedrag, 1210)
  await pool.query(`DELETE FROM offertes WHERE offertenummer = 900`)
})

test('Opvolgen: offerte zonder reactie, offerte verloopt, factuur te laat; Later verbergt 3 dagen; log idempotent', async () => {
  const offerte = async (nr: number, sentDagen: number, geldigOverDagen: number | null, status = 'gestuurd') => (await pool.query(
    `INSERT INTO offertes (offertenummer, klant_id, status, datum, geldig_tot, regels, korting_pct, btw_pct, accept_token, sent_at)
     VALUES ($1, $2, $3, (NOW() - make_interval(days => $4::int))::date,
             CASE WHEN $5::int IS NULL THEN NULL ELSE ((NOW() AT TIME ZONE 'Europe/Amsterdam')::date + $5::int) END,
             $6, 0, 21, $7, NOW() - make_interval(days => $4::int)) RETURNING id`,
    [nr, klant, status, sentDagen, geldigOverDagen, regels(1000), `tok${nr}`])).rows[0].id as number
  const oud = await offerte(101, 10, 30)          // 10 dagen geleden, geen reactie → offerte
  const verloopt = await offerte(102, 2, 2)       // verloopt over 2 dagen → verloopt
  await offerte(103, 3, 30)                        // te recent → niets
  await offerte(104, 20, 30, 'geaccepteerd')       // geaccepteerd → niets
  await offerte(105, 20, -1)                       // verlopen → niets
  await pool.query(`UPDATE offertes SET geopend_op = NOW() - INTERVAL '1 day' WHERE id = $1`, [oud]).catch(async () => {
    await pool.query(`ALTER TABLE offertes ADD COLUMN IF NOT EXISTS geopend_op TIMESTAMPTZ`)
    await pool.query(`UPDATE offertes SET geopend_op = NOW() - INTERVAL '1 day' WHERE id = $1`, [oud])
  })
  // Te late factuur: factuurdatum 30 dagen geleden, termijn 14 → 16 dagen te laat
  await pool.query(`DELETE FROM facturen WHERE status IN ('verstuurd', 'te_laat')`)
  const laat = (await pool.query(
    `INSERT INTO facturen (factuurnummer, klant_id, status, soort, factuurdatum, betalingstermijn, regels, btw_pct, betaal_token)
     VALUES ('F900', $1, 'verstuurd', 'normaal', (NOW() AT TIME ZONE 'Europe/Amsterdam')::date - 30, 14, $2, 21, 'betaaltok') RETURNING id`,
    [klant, regels(500)])).rows[0].id as number

  let { items } = await opvolgItems()
  const per = new Map(items.map(i => [i.sleutel, i]))
  assert.deepEqual(items.map(i => i.sleutel).sort(), [`factuur-${laat}`, `offerte-${oud}`, `verloopt-${verloopt}`].sort())
  const f = per.get(`factuur-${laat}`)!
  assert.equal(f.dagen, 16)
  assert.equal(f.bedrag, 605)
  assert.equal(f.link, 'https://portaal.example.invalid/betalen/betaaltok')
  const o = per.get(`offerte-${oud}`)!
  assert.equal(o.dagen, 10)
  assert.equal(o.plaats, 'Culemborg')
  assert.ok(o.geopendOp, 'geopend door klant')
  assert.equal(per.get(`verloopt-${verloopt}`)!.dagen, 2)
  // Volgorde: te laat, verloopt, offerte
  assert.deepEqual(items.map(i => i.soort), ['factuur', 'verloopt', 'offerte'])

  // WhatsApp: wa.me met het juiste nummer en een tekst met de offertelink
  const tekst = herinneringTekst(o)
  assert.match(tekst, /^Beste Jan,/)
  assert.match(tekst, /OZVT-0101/)
  assert.ok(tekst.includes('https://portaal.example.invalid/offerte/tok101'))
  const wa = whatsAppLink(waNummer(o.telefoon), tekst, false)
  assert.ok(wa.startsWith('https://wa.me/31612345678?text='), wa)
  assert.equal(decodeURIComponent(wa.split('?text=')[1]), tekst)
  assert.equal(waNummer('12'), null, 'ongeldig nummer → geen WhatsApp')
  const mail = herinneringMailto(f)
  assert.ok(mail.startsWith('mailto:jan@example.invalid?subject='), mail)
  assert.ok(decodeURIComponent(mail).includes('https://portaal.example.invalid/betalen/betaaltok'))

  // Later (via de route): 3 dagen weg
  const res = await uitstellenRoute(new NextRequest('http://localhost/api/vandaag/uitstellen', {
    method: 'POST', body: JSON.stringify({ soort: 'offerte', id: oud }), headers: { 'Content-Type': 'application/json' },
  }))
  assert.equal(res.status, 200)
  const tot = new Date((await res.json()).tot).getTime()
  assert.ok(Math.abs(tot - (Date.now() + 3 * 86400000)) < 60000, 'tot = nu + 3 dagen')
  ;({ items } = await opvolgItems())
  assert.ok(!items.some(i => i.sleutel === `offerte-${oud}`), 'verborgen na Later')
  // Na 3 dagen komt hij terug
  await pool.query(`UPDATE vandaag_uitgesteld SET tot = NOW() - INTERVAL '1 minute'`)
  ;({ items } = await opvolgItems())
  assert.ok(items.some(i => i.sleutel === `offerte-${oud}`), 'terug na afloop')
  // Nogmaals uitstellen is idempotent (geen dubbele rij)
  await stelUit('offerte', oud); await stelUit('offerte', oud)
  assert.equal((await pool.query(`SELECT COUNT(*)::int AS n FROM vandaag_uitgesteld`)).rows[0].n, 1)

  // Log: factuur_log en verzendlog, niet dubbel binnen een paar minuten
  assert.equal(await logOpvolging('factuur', laat, 'whatsapp'), true)
  assert.equal(await logOpvolging('factuur', laat, 'whatsapp'), false)
  assert.equal(await logOpvolging('factuur', laat, 'mail'), true)
  assert.equal(await logOpvolging('offerte', verloopt, 'whatsapp'), true)
  assert.equal(await logOpvolging('offerte', verloopt, 'whatsapp'), false)
  const fl = await sql`SELECT actie FROM factuur_log WHERE factuur_id = ${laat} ORDER BY id`
  assert.deepEqual(fl.map((r: any) => r.actie), ['herinnering_whatsapp', 'herinnering_mail'])
  ;({ items } = await opvolgItems())
  assert.ok(items.find(i => i.sleutel === `factuur-${laat}`)!.laatstHerinnerd)
  assert.ok(items.find(i => i.sleutel === `verloopt-${verloopt}`)!.laatstHerinnerd)
})

test('Projectbord: stap per project, loopt vast, nazorg 30 dagen, Volgende stap via de statusroute', async () => {
  await pool.query(`DELETE FROM facturen; DELETE FROM offertes;`)
  const klus = async (status: string, extra: Partial<{ gebeld: string; gebeldDagen: number; bijgewerktDagen: number; klant: number; werk: string }> = {}) => (await pool.query(
    `INSERT INTO klussen (klant_id, type_werk, status, gebeld_status, gebeld_op, bijgewerkt_op)
     VALUES ($1, $2, $3, $4, CASE WHEN $5::int IS NULL THEN NULL ELSE NOW() - make_interval(days => $5::int) END,
             NOW() - make_interval(days => COALESCE($6::int, 0))) RETURNING id`,
    [extra.klant ?? klant, extra.werk ?? 'Groepenkast', status, extra.gebeld ?? 'niet_gebeld', extra.gebeldDagen ?? null, extra.bijgewerktDagen ?? null])).rows[0].id as number
  const dossier = (id: number, kolom: string, waarde: string) => pool.query(
    `INSERT INTO project_dossier (klus_id, ${kolom}) VALUES ($1, $2) ON CONFLICT (klus_id) DO UPDATE SET ${kolom} = EXCLUDED.${kolom}`, [id, waarde])
  const nlDag = (minDagen: number) => plusDagen(vandaagSleutel(), -minDagen)
  const offerte = (klusId: number, p: { sentDagen?: number; geaccepteerd?: boolean; ex: number }) => pool.query(
    `INSERT INTO offertes (offertenummer, klant_id, klus_id, status, datum, regels, korting_pct, btw_pct, sent_at, accepted_at)
     VALUES (500, $1, $2, $3, CURRENT_DATE, $4, 0, 21, NOW() - make_interval(days => $5::int), $6)`,
    [klant, klusId, p.geaccepteerd ? 'geaccepteerd' : 'gestuurd', regels(p.ex), p.sentDagen ?? 1, p.geaccepteerd ? new Date(Date.now() - 2 * 86400000) : null])

  const A = await klus('nieuw')
  const B = await klus('nieuw', { gebeld: 'opgenomen', gebeldDagen: 20 })
  const C = await klus('in_behandeling'); await dossier(C, 'schouwing_op', nlDag(5))
  const D = await klus('offerte_gestuurd'); await offerte(D, { sentDagen: 3, ex: 2000 })
  const E = await klus('gepland'); await offerte(E, { sentDagen: 10, geaccepteerd: true, ex: 3000 })
  const F = await klus('gepland'); await dossier(F, 'stappen', JSON.stringify({ inkoop: nlDag(16) }))
  const G = await klus('gepland'); await dossier(G, 'stappen', JSON.stringify({ inkoop: '2020-01-01', installatie: nlDag(1) }))
  const H = await klus('afgerond', { bijgewerktDagen: 5 })
  const I = await klus('afgerond', { bijgewerktDagen: 40 })
  const J = await klus('afgerond', { bijgewerktDagen: 2 }); await dossier(J, 'stappen', JSON.stringify({ nazorg: '2026-01-01' }))
  await klus('nieuw', { klant: demoKlant })

  let bord = await projectbordData()
  const stap = (id: number) => bord.kaarten.find(k => k.id === id)?.stapSleutel ?? null
  assert.equal(stap(A), 'aanvraag')
  assert.equal(stap(B), 'schouwing')
  assert.equal(stap(C), 'offerte')
  assert.equal(stap(D), 'akkoord')
  assert.equal(stap(E), 'inkoop')
  assert.equal(stap(F), 'installatie')
  assert.equal(stap(G), 'oplevering')
  assert.equal(stap(H), 'nazorg')
  assert.equal(stap(I), null, 'afgerond > 30 dagen: niet op het bord')
  assert.equal(stap(J), null, 'nazorg afgevinkt: niet op het bord')
  assert.equal(bord.kaarten.length, 8, 'demo-klant niet op het bord')

  const kaart = (id: number) => bord.kaarten.find(k => k.id === id)!
  assert.equal(kaart(B).dagen, 20); assert.equal(kaart(B).looptVast, true)
  assert.equal(kaart(C).dagen, 5); assert.equal(kaart(C).looptVast, false)
  assert.equal(kaart(D).dagen, 3)
  assert.equal(kaart(E).bedrag, 3630, 'bedrag van de geaccepteerde offerte incl. btw')
  assert.equal(kaart(F).looptVast, true, 'inkoop 16 dagen geleden afgevinkt, installatie nog niet')
  assert.equal(kaart(H).looptVast, false, 'nazorg loopt niet vast')
  assert.deepEqual(bord.perStap.map(s => s.aantal), [1, 1, 1, 1, 1, 1, 1, 1])

  // Handmatig doorzetten alleen bij Schouwing ("Volgende stap") en Installatie ("Naar oplevering →"); de rest linkt
  const soorten = (id: number) => kaart(id).acties.map(a => a.soort)
  assert.deepEqual(soorten(B), ['link', 'status'])
  assert.deepEqual(soorten(F), ['stap'])
  for (const id of [A, C, D, E, G]) assert.deepEqual(soorten(id), ['link'])
  assert.deepEqual(soorten(H), [], 'nazorg: geen knop')
  assert.equal(kaart(A).acties[0].label, 'Schouwing plannen')
  assert.equal(kaart(E).acties[0].label, 'Inkoop openen')
  const res = await patchKlus(new NextRequest(`http://localhost/api/klussen/${B}`, {
    method: 'PATCH', body: JSON.stringify({ status: 'in_behandeling' }), headers: { 'Content-Type': 'application/json' },
  }), { params: Promise.resolve({ id: String(B) }) })
  assert.equal(res.status, 200)
  const res2 = await patchDossier(new NextRequest(`http://localhost/api/klussen/${F}/dossier`, {
    method: 'PATCH', body: JSON.stringify({ stap: 'installatie', gedaan: true }), headers: { 'Content-Type': 'application/json' },
  }), { params: Promise.resolve({ id: String(F) }) })
  assert.equal(res2.status, 200)
  bord = await projectbordData()
  assert.equal(bord.kaarten.find(k => k.id === B)?.stapSleutel, 'offerte')
  assert.equal(bord.kaarten.find(k => k.id === F)?.stapSleutel, 'oplevering')
  assert.equal((await pool.query(`SELECT status FROM klussen WHERE id = $1`, [F])).rows[0].status, 'gepland', 'status ongewijzigd')
  // Geen facturen aangemaakt
  assert.equal((await pool.query(`SELECT COUNT(*)::int AS n FROM facturen`)).rows[0].n, 0)
})
