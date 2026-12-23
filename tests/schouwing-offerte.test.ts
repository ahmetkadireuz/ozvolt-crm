/* ============================================================
   Unit-tests: schouwing → offerte (lib/schouwing-offerte.ts). Puur, geen database.

     TSX_TSCONFIG_PATH=tests/tsconfig.json NODE_PATH=/tmp/testdeps/node_modules \
     /tmp/testdeps/node_modules/.bin/tsx --test tests/schouwing-offerte.test.ts
   ============================================================ */
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  TEKST, REGEL_TEKST, heeftVasteSchouwing, leesVast, maakVoorstel, normaliseerVast, voorstelInvoegen, voorstelTotaal,
  zoekProduct, isUitSchouwing, type VoorstelProduct, type VoorstelInvoer,
} from '@/lib/schouwing-offerte'
import type { Pakket, PakketRegel } from '@/lib/pakketten-shared'

const regel = (r: Partial<PakketRegel>): PakketRegel => ({
  product_id: null, omschrijving: '', beschrijving: '', aantal: 1, prijs: null, btw: 21, aantal_vragen: false, eenheid: null, ...r,
})
const pakket = (p: Partial<Pakket> & Pick<Pakket, 'id' | 'naam' | 'seed_sleutel'>): Pakket => ({
  omschrijving: '', categorie: 'overig', actief: true, volgorde: 0, uo_items: [], wa_items: [], blok: null,
  regels: [], aangemaakt_op: '', bijgewerkt_op: '', ...p,
})

const LAADPAAL = pakket({
  id: 1, naam: 'Laadpaal 11 kW', seed_sleutel: 'laadpaal-11kw', blok: 'laadpaal',
  regels: [
    regel({ product_id: 50, aantal: 1, product: { id: 50, naam: 'Alfen Eve', omschrijving: 'Laadpaal Alfen Eve 11 kW', categorie: 'laadpaal', verkoopprijs_ex: 900, btw_pct: 21, actief: true, inkoopprijs_ex: 600 } }),
    regel({ omschrijving: 'Installatiekabel 5×6 mm²', aantal: 10, prijs: 8, aantal_vragen: true, eenheid: 'm' }),
    regel({ omschrijving: 'Montage en inregelen laadpaal', prijs: 250 }),
  ],
  uo_items: [{ soort: 'uitgangspunt', titel: 'Meterkast', tekst: 'Ruimte voor een extra groep.', meerprijs: null }],
  wa_items: [{ omschrijving: 'Parkeerplek vrij', door: 'klant', toelichting: '' }],
})
const BATTERIJ = pakket({
  id: 2, naam: 'Thuisbatterij', seed_sleutel: 'thuisbatterij', blok: 'thuisbatterij',
  regels: [regel({ omschrijving: 'Batterijmodule', aantal: 2, prijs: 2000, aantal_vragen: true, eenheid: 'st' })],
})
const GROEPENKAST = pakket({
  id: 3, naam: 'Groepenkast vervangen', seed_sleutel: 'groepenkast-vervangen',
  regels: [regel({ omschrijving: 'Groepenkast 3-fase', prijs: 600 }), regel({ omschrijving: 'Aardlekautomaat 1P+N', aantal: 8, prijs: 50, aantal_vragen: true, eenheid: 'st' })],
})
const ALLE = [LAADPAAL, BATTERIJ, GROEPENKAST]

const product = (p: Partial<VoorstelProduct> & Pick<VoorstelProduct, 'id' | 'omschrijving'>): VoorstelProduct => ({
  categorie: 'materiaal', verkoopprijs_ex: 10, btw_pct: 21, actief: true, ...p,
})
const PRODUCTEN: VoorstelProduct[] = [
  product({ id: 10, omschrijving: 'Installatiekabel 5×4 mm²', verkoopprijs_ex: 6.5, inkoopprijs_ex: 3 }),
  product({ id: 11, omschrijving: 'Doorvoer / kernboring', verkoopprijs_ex: 45 }),
  product({ id: 12, omschrijving: 'Graafwerk per meter', categorie: 'overig', verkoopprijs_ex: 35 }),
  product({ id: 13, omschrijving: 'Uitbreiding groepenkast', verkoopprijs_ex: 180 }),
]

const voorstel = (over: Partial<VoorstelInvoer>) => maakVoorstel({ soort: 'laadpaal', vast: {}, pakketten: ALLE, producten: PRODUCTEN, ...over })

describe('vaste velden', () => {
  test('normaliseren: onbekende sleutels en waarden vallen weg, getallen met komma', () => {
    assert.deepEqual(
      normaliseerVast({ aansluiting: '3-fase', hoofdzekering: '63A', kabellengte: '12,5', vrije_plekken: '2.7', onzin: 'x', doorvoeren: '-1' }),
      { aansluiting: '3-fase', kabellengte: 12.5, vrije_plekken: 3 },
    )
    assert.deepEqual(normaliseerVast({ aansluiting: '' }), { aansluiting: null }, 'leeg = wissen')
  })
  test('oude schouwing zonder vast: leeg en geen knop', () => {
    const oud = { aansluiting: '3-fase, 3×25A', ruimte_meterkast: '2 groepen vrij' }
    assert.deepEqual(leesVast(oud), {})
    assert.equal(heeftVasteSchouwing(oud), false)
    assert.equal(heeftVasteSchouwing({ ...oud, vast: { graafwerk: 0 } }), true, '0 m graafwerk telt als ingevuld')
  })
})

describe('a. pakket per soort (via seed_sleutel)', () => {
  test('laadpaal → Laadpaal 11 kW, thuisbatterij → Thuisbatterij', () => {
    assert.equal(voorstel({ soort: 'laadpaal' }).pakket?.id, 1)
    assert.equal(voorstel({ soort: 'thuisbatterij' }).pakket?.id, 2)
  })
  test('opzoeken via seed_sleutel, niet op naam', () => {
    const hernoemd = { ...LAADPAAL, naam: 'Mijn laadpaalpakket' }
    const v = voorstel({ pakketten: [hernoemd, BATTERIJ, GROEPENKAST] })
    assert.equal(v.pakket?.naam, 'Mijn laadpaalpakket')
    const zelfdeNaam = { ...BATTERIJ, id: 9, naam: 'Laadpaal 11 kW', seed_sleutel: null }
    assert.equal(voorstel({ pakketten: [zelfdeNaam] }).pakket, null)
  })
  test('standaard: geen pakket, of Groepenkast vervangen bij verouderd', () => {
    assert.equal(voorstel({ soort: 'standaard', vast: { groepenkast: 'goed' } }).pakket, null)
    assert.equal(voorstel({ soort: 'standaard', vast: { groepenkast: 'verouderd' } }).pakket?.id, 3)
  })
  test('pakket verwijderd: door zonder pakket, met waarschuwing', () => {
    const v = voorstel({ pakketten: [BATTERIJ, GROEPENKAST], vast: { kabellengte: 12 } })
    assert.equal(v.pakket, null)
    assert.deepEqual(v.pakketRegels, [])
    assert.ok(v.waarschuwingen.some(w => w.includes('Laadpaal 11 kW') && w.includes('verwijderd of staat uit')))
    // Kabel komt dan als losse regel
    assert.equal(v.extraRegels.find(r => r.sleutel === 'extra:kabel')?.aantal, 12)
  })
  test('pakket inactief: door zonder pakket, met waarschuwing', () => {
    const v = voorstel({ soort: 'thuisbatterij', pakketten: [{ ...BATTERIJ, actief: false }] })
    assert.equal(v.pakket, null)
    assert.equal(v.waarschuwingen.length, 1)
  })
})

describe('b. kabel, doorvoeren en graafwerk', () => {
  test('kabellengte vult de "aantal vragen"-regel in meters', () => {
    const v = voorstel({ vast: { kabellengte: 18.5 } })
    assert.deepEqual(v.aantallen, { 1: 18.5 })
    assert.equal(v.pakketRegels[1].aantal, 18.5)
    assert.equal(v.pakketRegels[1].eenheid, 'm')
    assert.equal(v.extraRegels.length, 0)
  })
  test('geen kabellengte: pakketaantal blijft, met waarschuwing', () => {
    const v = voorstel({ vast: { aansluiting: '3-fase' } })
    assert.equal(v.pakketRegels[1].aantal, 10)
    assert.ok(v.waarschuwingen.includes(TEKST.waarschuwingGeenKabellengte))
  })
  test('doorvoeren en graafwerk worden aparte regels met bijpassend product', () => {
    const v = voorstel({ vast: { kabellengte: 12, doorvoeren: 2, graafwerk: 6 } })
    const doorvoer = v.extraRegels.find(r => r.sleutel === 'extra:doorvoer')!
    const graaf = v.extraRegels.find(r => r.sleutel === 'extra:graafwerk')!
    assert.deepEqual([doorvoer.product_id, doorvoer.aantal, doorvoer.prijs], [11, 2, 45])
    assert.deepEqual([graaf.product_id, graaf.aantal, graaf.eenheid, graaf.prijs], [12, 6, 'm', 35])
  })
  test('graafwerk 0 = geen regel', () => {
    assert.equal(voorstel({ vast: { graafwerk: 0, doorvoeren: 0 } }).extraRegels.length, 0)
  })
  test('thuisbatterij zonder meterregel in het pakket: kabel als losse regel met product', () => {
    const v = voorstel({ soort: 'thuisbatterij', vast: { kabellengte: 7 } })
    const k = v.extraRegels.find(r => r.sleutel === 'extra:kabel')!
    assert.deepEqual([k.product_id, k.aantal, k.prijs, k.inkoop_ex], [10, 7, 6.5, 3])
  })
  test('ontbrekende producten: vrije regel zonder prijs', () => {
    const v = voorstel({ producten: [], vast: { doorvoeren: 3, graafwerk: 4 } })
    const d = v.extraRegels.find(r => r.sleutel === 'extra:doorvoer')!
    assert.deepEqual([d.omschrijving, d.prijs, d.product_id], [REGEL_TEKST.doorvoer, null, null])
    const t = voorstelTotaal(v)
    assert.equal(t.zonderPrijs, 2)
  })
  test('zoekProduct: alleen actief, categorie materiaal of overig', () => {
    const lijst = [
      product({ id: 1, omschrijving: 'Doorvoer', actief: false }),
      product({ id: 2, omschrijving: 'Doorvoer', categorie: 'laadpaal' }),
      product({ id: 3, omschrijving: 'Kernboring', categorie: 'overig' }),
    ]
    assert.equal(zoekProduct(lijst, ['doorvoer', 'boring'])?.id, 3)
  })
})

describe('c. meterkast vol', () => {
  test('0 vrije plekken: regel uitbreiding + optie groepenkast met indicatie meerprijs', () => {
    const v = voorstel({ vast: { vrije_plekken: 0 } })
    assert.ok(v.extraRegels.some(r => r.sleutel === 'extra:uitbreiding' && r.product_id === 13))
    const optie = v.opties.find(o => o.sleutel === 'optie:groepenkast')!
    assert.equal(optie.titel, 'Groepenkast vervangen')
    assert.equal(optie.meerprijs, 600 + 8 * 50)
  })
  test('genoeg plekken: niets', () => {
    const v = voorstel({ vast: { vrije_plekken: 1 } })
    assert.equal(v.extraRegels.length, 0)
    assert.equal(v.opties.filter(o => o.sleutel === 'optie:groepenkast').length, 0)
  })
  test('standaard: minder plekken dan extra groepen', () => {
    assert.ok(voorstel({ soort: 'standaard', vast: { vrije_plekken: 2, extra_groepen: 3 } }).extraRegels.some(r => r.sleutel === 'extra:uitbreiding'))
    assert.ok(!voorstel({ soort: 'standaard', vast: { vrije_plekken: 3, extra_groepen: 3 } }).extraRegels.some(r => r.sleutel === 'extra:uitbreiding'))
  })
  test('pakket groepenkast verwijderd: optie zonder meerprijs, met waarschuwing; geen product: regel zonder prijs', () => {
    const v = voorstel({ pakketten: [LAADPAAL], producten: [], vast: { vrije_plekken: 0, kabellengte: 10 } })
    assert.equal(v.opties.find(o => o.sleutel === 'optie:groepenkast')?.meerprijs, null)
    assert.ok(v.waarschuwingen.includes(TEKST.waarschuwingOptieZonderPrijs))
    const u = v.extraRegels.find(r => r.sleutel === 'extra:uitbreiding')!
    assert.deepEqual([u.omschrijving, u.prijs], ['Uitbreiding groepenkast', null])
  })
})

describe('d. 1-fase bij laadpaal 11 of 22 kW', () => {
  for (const kw of ['11', '22']) {
    test(`${kw} kW op 1-fase`, () => {
      const v = voorstel({ vast: { aansluiting: '1-fase', vermogen: kw } })
      assert.ok(v.uitgangspunten.some(u => u.tekst === 'Bij een 1-fase aansluiting is het laadvermogen maximaal 3,7 kW.'))
      assert.ok(v.opties.some(o => o.tekst === 'Verzwaring naar 3-fase aanvragen bij de netbeheerder (kosten netbeheerder niet inbegrepen).'))
      assert.ok(v.waarschuwingen.includes(`Klant wil ${kw} kW maar heeft 1-fase`))
    })
  }
  test('niet bij 3-fase, niet bij 3,7 kW en niet bij een thuisbatterij', () => {
    for (const v of [
      voorstel({ vast: { aansluiting: '3-fase', vermogen: '11' } }),
      voorstel({ vast: { aansluiting: '1-fase', vermogen: '3.7' } }),
      voorstel({ soort: 'thuisbatterij', vast: { aansluiting: '1-fase', vermogen: '11' } }),
    ]) {
      assert.ok(!v.opties.some(o => o.sleutel === 'optie:verzwaring'))
      assert.ok(!v.waarschuwingen.some(w => w.includes('1-fase')))
    }
  })
})

describe('e. aardlek of verouderde kast', () => {
  for (const vast of [{ aardlek: 'nee' }, { aardlek: 'deels' }, { groepenkast: 'verouderd' }]) {
    test(JSON.stringify(vast), () => {
      const v = voorstel({ vast })
      assert.equal(v.opties.filter(o => o.sleutel === 'optie:groepenkast').length, 1)
      assert.ok(v.uitgangspunten.some(u => u.sleutel === 'up:groepenkast' && u.tekst.includes('vervangen wordt geadviseerd')))
    })
  }
  test('aardlek ja en kast goed: niets', () => {
    const v = voorstel({ vast: { aardlek: 'ja', groepenkast: 'goed' } })
    assert.ok(!v.opties.some(o => o.sleutel === 'optie:groepenkast'))
    assert.ok(!v.uitgangspunten.some(u => u.sleutel === 'up:groepenkast'))
  })
  test('meterkast vol én geen aardlek: één optie', () => {
    const v = voorstel({ vast: { aardlek: 'nee', vrije_plekken: 0 } })
    assert.equal(v.opties.filter(o => o.sleutel === 'optie:groepenkast').length, 1)
  })
  test('standaard verouderd: pakket Groepenkast vervangen, geen dubbele optie of uitbreiding', () => {
    const v = voorstel({ soort: 'standaard', vast: { groepenkast: 'verouderd', vrije_plekken: 0, extra_groepen: 2 } })
    assert.equal(v.pakket?.id, 3)
    assert.ok(!v.opties.some(o => o.sleutel === 'optie:groepenkast'))
    assert.ok(!v.extraRegels.some(r => r.sleutel === 'extra:uitbreiding'))
    assert.ok(v.uitgangspunten.some(u => u.sleutel === 'up:groepenkast'))
  })
  test('geen normnummers in de teksten', () => {
    const v = voorstel({ vast: { aardlek: 'nee', aansluiting: '1-fase', vermogen: '22', vrije_plekken: 0 } })
    for (const t of [...v.opties, ...v.uitgangspunten]) assert.ok(!/NEN\s?\d/.test(t.tekst), t.tekst)
  })
})

describe('f. plek en route', () => {
  test('vrije tekst plek en kabelroute als uitgangspunt', () => {
    const v = voorstel({ vast: { kabellengte: 12 }, vrij: { plek: 'Oprit, gevel naast voordeur', kabelroute: 'via kruipruimte, ca. 12 m' } })
    assert.ok(v.uitgangspunten.some(u => u.titel === 'Plek' && u.tekst === 'Oprit, gevel naast voordeur'))
    assert.ok(v.uitgangspunten.some(u => u.titel === 'Kabelroute' && u.tekst === 'via kruipruimte, ca. 12 m'))
  })
  test('route zonder lengte krijgt de kabellengte erbij', () => {
    const v = voorstel({ vast: { kabellengte: 12 }, vrij: { kabelroute: 'via kruipruimte' } })
    assert.ok(v.uitgangspunten.some(u => u.tekst === 'via kruipruimte, ca. 12 m'))
  })
  test('zonder vrije tekst: plek uit de vaste keuze', () => {
    assert.ok(voorstel({ soort: 'thuisbatterij', vast: { plek: 'garage' } }).uitgangspunten.some(u => u.tekst === 'Plaatsing in de garage'))
    assert.ok(!voorstel({ vast: {} }).uitgangspunten.some(u => u.titel === 'Plek'))
  })
  test('paalmontage: waarschuwing voor Ahmet', () => {
    assert.ok(voorstel({ vast: { montage: 'paal' } }).waarschuwingen.includes(TEKST.waarschuwingPaal))
  })
})

describe('pakketteksten die de schouwing tegenspreekt', () => {
  const MET_TEKSTEN = { ...LAADPAAL, uo_items: [
    { soort: 'uitgangspunt' as const, titel: 'Meterkast', tekst: 'De woning heeft een 3-fase aansluiting.', meerprijs: null },
    { soort: 'uitgangspunt' as const, titel: 'Kabelroute', tekst: 'Zonder graafwerk.', meerprijs: null },
    { soort: 'uitgangspunt' as const, titel: 'Montageplek', tekst: 'Aan een stevige gevel.', meerprijs: null },
    { soort: 'optie' as const, titel: 'Load balancing', tekst: '', meerprijs: null },
  ] }
  test('1-fase, eigen kabelroute en plek: pakketteksten standaard uit', () => {
    const v = voorstel({ pakketten: [MET_TEKSTEN], vast: { aansluiting: '1-fase' }, vrij: { kabelroute: 'via kruipruimte', plek: 'Oprit' } })
    assert.deepEqual(v.standaardUit, ['pakket-uo:0', 'pakket-uo:1', 'pakket-uo:2'])
    assert.ok(v.uitgangspunten.filter(u => v.standaardUit.includes(u.sleutel)).every(u => u.reden === TEKST.redenTegenspraak))
  })
  test('3-fase, ruimte en geen vrije tekst: alles aan', () => {
    assert.deepEqual(voorstel({ pakketten: [MET_TEKSTEN], vast: { aansluiting: '3-fase', vrije_plekken: 2 } }).standaardUit, [])
  })
})

describe('invoegen en totaal', () => {
  const v = voorstel({ vast: { kabellengte: 15, doorvoeren: 1, aansluiting: '1-fase', vermogen: '11' }, producten: [] })

  test('totaal met actuele prijzen, uitgevinkte regels tellen niet mee', () => {
    const t = voorstelTotaal(v)
    assert.equal(t.verkoop, 900 + 15 * 8 + 250)
    assert.equal(t.zonderPrijs, 1) // doorvoer zonder product
    assert.equal(voorstelTotaal(v, ['pakket:0']).verkoop, 15 * 8 + 250)
  })

  test('nieuwe offerte: lege startregel weg, alle regels met bron schouwing, teksten en werkafspraken erbij', () => {
    const r = voorstelInvoegen({ voorstel: v, regels: [{ omschrijving: '', aantal: 1, prijs: 0, btw: 21 }], uoItems: [], waItems: [] })
    assert.equal(r.regels.length, 4)
    assert.ok(r.regels.every(isUitSchouwing))
    assert.deepEqual([r.regels[0].product_id, r.regels[0].inkoop_ex, r.regels[0].prijs], [50, 600, 900])
    assert.equal(r.regels[3].prijs, 0, 'geen prijs = 0, blokkeert versturen')
    assert.ok(r.uoItems.some(u => u.titel === 'Meterkast'), 'uitgangspunt uit het pakket')
    assert.ok(r.uoItems.some(u => u.soort === 'optie' && u.titel === 'Verzwaring naar 3-fase'))
    assert.equal(r.waItems.length, 1)
    assert.equal(r.pakketGebruikt, true)
  })

  test('toevoegen aan concept: alleen toevoegen, dubbele teksten overslaan', () => {
    const bestaand = [{ omschrijving: 'Montage en inregelen laadpaal', aantal: 1, prijs: 300, btw: 21 }]
    const uo = [{ soort: 'uitgangspunt' as const, titel: 'Meterkast', tekst: 'Ruimte voor een extra groep.', meerprijs: null }]
    const r = voorstelInvoegen({ voorstel: v, regels: bestaand, uoItems: uo, waItems: [] })
    assert.equal(r.regels[0].prijs, 300, 'bestaande regel blijft ongewijzigd')
    assert.equal(r.regels.filter(x => x.omschrijving === 'Montage en inregelen laadpaal').length, 1)
    assert.equal(r.uoItems.filter(x => x.titel === 'Meterkast').length, 1)
    assert.equal(r.overgeslagen, 2)
    // Tweede keer: alles staat er al
    const nog = voorstelInvoegen({ voorstel: v, regels: r.regels, uoItems: r.uoItems, waItems: r.waItems })
    assert.equal(nog.nieuweRegels.length + nog.nieuweUo.length + nog.nieuweWa.length, 0)
  })

  test('uitvinken: regels, opties en pakket', () => {
    const allesPakketUit = [...v.pakketRegels.map(r => r.sleutel), 'pakket-uo:0', 'pakket-wa:0']
    const r = voorstelInvoegen({ voorstel: v, uit: [...allesPakketUit, 'optie:verzwaring'], regels: [], uoItems: [], waItems: [] })
    assert.equal(r.pakketGebruikt, false)
    assert.deepEqual(r.nieuweRegels.map(x => x.omschrijving), [REGEL_TEKST.doorvoer])
    assert.ok(!r.uoItems.some(u => u.titel === 'Verzwaring naar 3-fase'))
  })
})
