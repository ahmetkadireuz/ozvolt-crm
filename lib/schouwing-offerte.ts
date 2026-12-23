/* ============================================================
   Schouwing → offerte (puur: geen database, bruikbaar in server en client).

   De vaste schouwingsvelden (project_dossier.schouwing.vast) worden met vaste
   regels omgezet in een voorstel: pakket, aantallen per pakketregel, extra
   regels, opties, uitgangspunten en waarschuwingen voor Ahmet. Ahmet ziet het
   voorstel eerst in een venster, kan regels uitvinken en controleert de
   offerte daarna altijd zelf.

   Drempels en teksten staan hieronder als constanten, zodat ze makkelijk aan
   te passen zijn. Geen normnummers beloven; zakelijk en neutraal formuleren.
   ============================================================ */

import type { RegelItem } from '@/lib/utils'
import type { UoItem } from '@/lib/uitgangspunten'
import type { ProjectSoort } from '@/lib/project-dossier'
import {
  actueleBtw, actuelePrijs, pakketIndicatie, productNaamKort,
  type Pakket, type PakketRegel, type PakketWaItem,
} from '@/lib/pakketten-shared'

/* ---------- Constanten (drempels en teksten) ---------- */

/** Welk startpakket per soort (opgezocht via seed_sleutel, niet op naam). */
export const PAKKET_PER_SOORT: Record<ProjectSoort, string | null> = {
  laadpaal: 'laadpaal-11kw',
  thuisbatterij: 'thuisbatterij',
  standaard: null,
}
/** Standaard met een verouderde groepenkast: dit pakket. Ook de bron van de optie "Groepenkast vervangen". */
export const PAKKET_GROEPENKAST = 'groepenkast-vervangen'

/** Aantal vrije plekken in de meterkast dat nodig is (standaard: het aantal gewenste extra groepen). */
export const NODIGE_PLEKKEN: Record<Exclude<ProjectSoort, 'standaard'>, number> = { laadpaal: 1, thuisbatterij: 1 }

/** Laadvermogens (kW) waarvoor een 3-fase aansluiting nodig is. */
export const VERMOGEN_DRIEFASE = ['11', '22']

/** Zoekwoorden voor producten in Producten & prijzen (categorie materiaal of overig), in volgorde van voorkeur. */
export const PRODUCT_CATEGORIEEN_ZOEK = ['materiaal', 'overig']
export const PRODUCT_ZOEK = {
  kabel: ['installatiekabel', 'kabel'],
  doorvoer: ['doorvoer', 'boring'],
  graafwerk: ['graafwerk', 'graven', 'sleuf'],
  uitbreiding: ['uitbreiding groepenkast', 'uitbreidingskast', 'uitbreiding'],
} as const

/** Omschrijvingen van extra regels (als er geen bijpassend product is: vrije regel zonder prijs). */
export const REGEL_TEKST = {
  kabel: 'Installatiekabel',
  doorvoer: 'Doorvoer / boring door muur of vloer',
  graafwerk: 'Graafwerk kabelsleuf, inclusief herstel bestrating',
  uitbreiding: 'Uitbreiding groepenkast',
}

export const TEKST = {
  eenFaseUitgangspunt: { titel: 'Laadvermogen', tekst: 'Bij een 1-fase aansluiting is het laadvermogen maximaal 3,7 kW.' },
  verzwaringOptie: {
    titel: 'Verzwaring naar 3-fase',
    tekst: 'Verzwaring naar 3-fase aanvragen bij de netbeheerder (kosten netbeheerder niet inbegrepen).',
  },
  groepenkastOptie: {
    titel: 'Groepenkast vervangen',
    tekst: 'Nieuwe groepenkast met aardlekautomaten in plaats van de bestaande kast. De meerprijs is een indicatie.',
  },
  groepenkastUitgangspunt: {
    titel: 'Groepenkast',
    tekst: 'Bij de schouwing is geconstateerd dat de groepenkast niet aan de huidige eisen voldoet (aardlekbeveiliging); vervangen wordt geadviseerd.',
  },
  plekTitel: 'Plek',
  /** Titels van pakket-uitgangspunten die vervallen als de schouwing iets anders zegt */
  pakketMeterkastTitel: 'Meterkast',
  pakketPlekTitels: ['Montageplek', 'Plaatsing'],
  redenTegenspraak: 'Uitgevinkt: de schouwing zegt iets anders',
  kabelrouteTitel: 'Kabelroute',
  waarschuwingEenFase: (kw: string) => `Klant wil ${kw.replace('.', ',')} kW maar heeft 1-fase`,
  waarschuwingPakketWeg: (naam: string) =>
    `Het pakket "${naam}" is verwijderd of staat uit. Het voorstel is zonder dat pakket gemaakt.`,
  waarschuwingOptieZonderPrijs: 'Het pakket "Groepenkast vervangen" is verwijderd of staat uit: de optie heeft geen indicatie van de meerprijs.',
  waarschuwingPaal: 'Montage op een paal: het pakket gaat uit van gevelmontage. Voeg zo nodig een paal of voet toe.',
  waarschuwingGeenKabellengte: 'Kabellengte niet ingevuld: het aantal meters uit het pakket is aangehouden.',
}

/** Leesbare namen van pakketten (voor waarschuwingen als het pakket weg is). */
export const PAKKET_NAAM: Record<string, string> = {
  'laadpaal-11kw': 'Laadpaal 11 kW',
  thuisbatterij: 'Thuisbatterij',
  'groepenkast-vervangen': 'Groepenkast vervangen',
}

/* ---------- Vaste schouwingsvelden ---------- */

export type Keuzeveld = {
  sleutel: string; label: string; soort: 'keuze'
  opties: { waarde: string; label: string }[]
}
export type Getalveld = {
  sleutel: string; label: string; soort: 'getal'
  /** 'numeric' voor aantallen, 'decimal' voor meters */
  invoer: 'numeric' | 'decimal'
  eenheid?: string
  hulp?: string
}
export type VastVeld = Keuzeveld | Getalveld

const keuze = (sleutel: string, label: string, opties: [string, string][]): Keuzeveld =>
  ({ sleutel, label, soort: 'keuze', opties: opties.map(([waarde, l]) => ({ waarde, label: l })) })
const getal = (sleutel: string, label: string, invoer: Getalveld['invoer'], eenheid?: string, hulp?: string): Getalveld =>
  ({ sleutel, label, soort: 'getal', invoer, eenheid, hulp })

export const VAST_ALGEMEEN: VastVeld[] = [
  keuze('aansluiting', 'Aansluiting', [['1-fase', '1-fase'], ['3-fase', '3-fase']]),
  keuze('hoofdzekering', 'Hoofdzekering', [['25A', '25A'], ['35A', '35A'], ['40A', '40A'], ['anders', 'Anders']]),
  getal('vrije_plekken', 'Vrije plekken in de meterkast', 'numeric', 'st'),
  keuze('aardlek', 'Aardlekbeveiliging aanwezig', [['ja', 'Ja'], ['nee', 'Nee'], ['deels', 'Deels']]),
  keuze('groepenkast', 'Staat groepenkast', [['goed', 'Goed'], ['verouderd', 'Verouderd']]),
]

export const VAST_PER_SOORT: Record<ProjectSoort, VastVeld[]> = {
  laadpaal: [
    keuze('vermogen', 'Gewenst vermogen', [['3.7', '3,7 kW'], ['7.4', '7,4 kW'], ['11', '11 kW'], ['22', '22 kW']]),
    getal('kabellengte', 'Kabellengte meterkast → laadpaal', 'decimal', 'm'),
    getal('doorvoeren', 'Doorvoeren of boringen', 'numeric', 'st'),
    getal('graafwerk', 'Graafwerk', 'decimal', 'm', '0 = geen graafwerk'),
    keuze('montage', 'Montage', [['gevel', 'Gevel'], ['paal', 'Paal']]),
  ],
  thuisbatterij: [
    getal('kabellengte', 'Kabellengte', 'decimal', 'm'),
    getal('doorvoeren', 'Doorvoeren', 'numeric', 'st'),
    keuze('plek', 'Plek', [['binnen', 'Binnen'], ['garage', 'Garage'], ['buiten', 'Buiten']]),
    keuze('omvormer', 'Bestaande omvormer', [['hybride', 'Hybride'], ['string', 'String'], ['geen', 'Geen']]),
  ],
  standaard: [
    getal('extra_groepen', 'Gewenste extra groepen', 'numeric', 'st'),
    getal('kabellengte', 'Kabellengte', 'decimal', 'm'),
    getal('doorvoeren', 'Doorvoeren', 'numeric', 'st'),
  ],
}

export function vasteVelden(soort: ProjectSoort): VastVeld[] {
  return [...VAST_ALGEMEEN, ...VAST_PER_SOORT[soort]]
}

/** Alle velden die ooit voorkomen (voor het controleren van invoer, los van de soort). */
const ALLE_VELDEN = new Map<string, VastVeld>()
for (const v of [...VAST_ALGEMEEN, ...Object.values(VAST_PER_SOORT).flat()]) if (!ALLE_VELDEN.has(v.sleutel)) ALLE_VELDEN.set(v.sleutel, v)

/** Opgeslagen vorm: keuzes als tekst, getallen als getal. Ontbrekend = niet ingevuld. */
export type Vast = Record<string, string | number>

/** Getal uit invoer ('12,5', 12.5); leeg of ongeldig = null. Nooit negatief, maximaal 10.000. */
export function leesGetal(v: unknown): number | null {
  if (v === null || v === undefined) return null
  const t = typeof v === 'number' ? String(v) : String(v).trim().replace(/\s/g, '').replace(',', '.')
  if (t === '') return null
  const n = Number(t)
  if (!Number.isFinite(n) || n < 0) return null
  return Math.min(Math.round(n * 100) / 100, 10000)
}

/**
 * Controleert één wijziging of een hele opgeslagen set: onbekende sleutels en waarden vallen weg.
 * Een lege waarde (null of '') betekent "wissen" en komt terug als null.
 */
export function normaliseerVast(raw: unknown): Record<string, string | number | null> {
  const uit: Record<string, string | number | null> = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return uit
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const veld = ALLE_VELDEN.get(k)
    if (!veld) continue
    if (v === null || v === '') { uit[k] = null; continue }
    if (veld.soort === 'keuze') {
      const w = String(v)
      if (veld.opties.some(o => o.waarde === w)) uit[k] = w
    } else {
      const n = leesGetal(v)
      if (n !== null) uit[k] = veld.invoer === 'numeric' ? Math.round(n) : n
    }
  }
  return uit
}

/** De vaste velden uit project_dossier.schouwing (oude schouwingen hebben ze niet: leeg). */
export function leesVast(schouwing: unknown): Vast {
  const s = schouwing && typeof schouwing === 'object' ? (schouwing as Record<string, unknown>).vast : null
  const n = normaliseerVast(s)
  const uit: Vast = {}
  for (const [k, v] of Object.entries(n)) if (v !== null) uit[k] = v
  return uit
}

/** Is er minstens één vast schouwingsveld ingevuld? (dan verschijnt "Offerte maken uit schouwing") */
export function heeftVasteSchouwing(schouwing: unknown): boolean {
  return Object.keys(leesVast(schouwing)).length > 0
}

/* ---------- Voorstel ---------- */

/** Product uit Producten & prijzen, zoals het voorstel het nodig heeft. */
export type VoorstelProduct = {
  id: number
  categorie: string
  merk?: string | null
  model?: string | null
  variant?: string | null
  omschrijving: string | null
  verkoopprijs_ex: number | null
  btw_pct: number
  actief: boolean
  inkoopprijs_ex?: number | null
}

export type VoorstelRegel = {
  /** Om uit te vinken: 'pakket:<index>' of 'extra:<soort>' */
  sleutel: string
  omschrijving: string
  beschrijving: string
  aantal: number
  eenheid: string
  /** Verkoopprijs ex btw per eenheid (actueel); null = nog invullen */
  prijs: number | null
  btw: number
  product_id: number | null
  inkoop_ex: number | null
  /** Waarom de regel erin staat (alleen voor Ahmet) */
  reden?: string
}

export type VoorstelTekst = UoItem & { sleutel: string; reden?: string }
export type VoorstelWa = PakketWaItem & { sleutel: string }

export type Voorstel = {
  soort: ProjectSoort
  pakket: { id: number; naam: string; seed_sleutel: string } | null
  /** Aantal per regelindex van het pakket (alleen regels die het voorstel invult) */
  aantallen: Record<number, number>
  /** Alle regels van het pakket, met de aantallen uit de schouwing */
  pakketRegels: VoorstelRegel[]
  extraRegels: VoorstelRegel[]
  opties: VoorstelTekst[]
  uitgangspunten: VoorstelTekst[]
  /** Werkafspraken uit het pakket */
  werkafspraken: VoorstelWa[]
  waarschuwingen: string[]
  /** Sleutels die standaard uitgevinkt staan: pakketteksten die de schouwing tegenspreekt (Ahmet kan ze weer aanzetten) */
  standaardUit: string[]
}

export type VoorstelInvoer = {
  soort: ProjectSoort
  vast: Vast
  /** Vrije tekst van de schouwing (plek, kabelroute, ...) */
  vrij?: Record<string, unknown>
  /** Alle pakketten (ook inactieve) met de actuele producten per regel */
  pakketten: Pakket[]
  /** Producten uit Producten & prijzen (het voorstel kijkt alleen naar actieve, categorie materiaal/overig) */
  producten: VoorstelProduct[]
}

const rond2 = (n: number) => Math.round(n * 100) / 100
const tekstVan = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const num = (vast: Vast, k: string): number | null => (typeof vast[k] === 'number' ? (vast[k] as number) : null)
const str = (vast: Vast, k: string): string | null => (typeof vast[k] === 'string' ? (vast[k] as string) : null)

function vindPakket(pakketten: Pakket[], seed: string | null): Pakket | null {
  if (!seed) return null
  return pakketten.find(p => p.seed_sleutel === seed) ?? null
}

function productTekst(p: VoorstelProduct): string {
  return `${productNaamKort(p)} ${p.omschrijving ?? ''}`.toLowerCase()
}

/** Eerste actieve product (materiaal/overig) waarvan de naam een van de zoekwoorden bevat, in volgorde van de zoekwoorden. */
export function zoekProduct(producten: VoorstelProduct[], zoek: readonly string[]): VoorstelProduct | null {
  const kandidaten = producten.filter(p => p.actief && PRODUCT_CATEGORIEEN_ZOEK.includes(p.categorie))
  for (const woord of zoek) {
    const w = woord.toLowerCase()
    const hit = kandidaten.find(p => productTekst(p).includes(w))
    if (hit) return hit
  }
  return null
}

function extraRegel(sleutel: keyof typeof PRODUCT_ZOEK, aantal: number, eenheid: string, producten: VoorstelProduct[], reden: string): VoorstelRegel {
  const p = zoekProduct(producten, PRODUCT_ZOEK[sleutel])
  const getalOfNull = (v: unknown) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v))
  return {
    sleutel: `extra:${sleutel}`,
    omschrijving: p ? ((p.omschrijving ?? '').trim() || productNaamKort(p)) : REGEL_TEKST[sleutel],
    beschrijving: '',
    aantal,
    eenheid,
    prijs: p ? getalOfNull(p.verkoopprijs_ex) : null,
    btw: p ? (getalOfNull(p.btw_pct) ?? 21) : 21,
    product_id: p ? p.id : null,
    inkoop_ex: p ? getalOfNull(p.inkoopprijs_ex) : null,
    reden,
  }
}

function pakketRegelVoorstel(r: PakketRegel, i: number, aantal: number): VoorstelRegel {
  const p = r.product_id != null ? r.product ?? null : null
  const prijs = actuelePrijs(r)
  return {
    sleutel: `pakket:${i}`,
    omschrijving: r.omschrijving.trim() || (p ? (p.omschrijving ?? '').trim() || p.naam : ''),
    beschrijving: r.beschrijving ?? '',
    aantal,
    eenheid: r.eenheid ?? 'st',
    prijs: prijs === null || prijs === undefined ? null : Number(prijs),
    btw: actueleBtw(r),
    product_id: p ? p.id : null,
    inkoop_ex: p && p.inkoopprijs_ex != null ? Number(p.inkoopprijs_ex) : null,
  }
}

/**
 * Het voorstel voor een offerte uit de vaste schouwingsvelden (regels a t/m f, zie de PR).
 * Puur: alle gegevens (pakketten, producten) komen als invoer mee.
 */
export function maakVoorstel(inv: VoorstelInvoer): Voorstel {
  const { soort, vast, pakketten, producten } = inv
  const vrij = inv.vrij ?? {}
  const waarschuwingen: string[] = []
  const extraRegels: VoorstelRegel[] = []
  const opties: VoorstelTekst[] = []
  const uitgangspunten: VoorstelTekst[] = []

  // ── a. Pakket per soort ──
  const verouderd = str(vast, 'groepenkast') === 'verouderd'
  const seed = soort === 'standaard' ? (verouderd ? PAKKET_GROEPENKAST : null) : PAKKET_PER_SOORT[soort]
  let pakket = vindPakket(pakketten, seed)
  if (seed && (!pakket || !pakket.actief)) {
    waarschuwingen.push(TEKST.waarschuwingPakketWeg(pakket?.naam || PAKKET_NAAM[seed] || seed))
    pakket = null
  }
  const pakketIsGroepenkast = pakket?.seed_sleutel === PAKKET_GROEPENKAST

  // ── b. Kabel, doorvoeren en graafwerk ──
  const aantallen: Record<number, number> = {}
  const kabel = num(vast, 'kabellengte')
  const meterIndex = pakket ? pakket.regels.findIndex(r => r.aantal_vragen && (r.eenheid ?? '').toLowerCase() === 'm') : -1
  if (meterIndex >= 0) {
    if (kabel !== null && kabel > 0) aantallen[meterIndex] = kabel
    else waarschuwingen.push(TEKST.waarschuwingGeenKabellengte)
  } else if (kabel !== null && kabel > 0) {
    extraRegels.push(extraRegel('kabel', kabel, 'm', producten, `Kabellengte ${String(kabel).replace('.', ',')} m uit de schouwing`))
  }
  const doorvoeren = num(vast, 'doorvoeren')
  if (doorvoeren !== null && doorvoeren > 0) {
    extraRegels.push(extraRegel('doorvoer', doorvoeren, 'st', producten, `${doorvoeren} doorvoer${doorvoeren === 1 ? '' : 'en'} uit de schouwing`))
  }
  const graaf = soort === 'laadpaal' ? num(vast, 'graafwerk') : null
  if (graaf !== null && graaf > 0) {
    extraRegels.push(extraRegel('graafwerk', graaf, 'm', producten, `Graafwerk ${String(graaf).replace('.', ',')} m uit de schouwing`))
  }

  // Optie "Groepenkast vervangen" (c en e): één keer, met de indicatie uit het pakket
  const groepenkastPakket = vindPakket(pakketten, PAKKET_GROEPENKAST)
  const gkBruikbaar = groepenkastPakket && groepenkastPakket.actief ? groepenkastPakket : null
  function optieGroepenkast(reden: string) {
    if (pakketIsGroepenkast) return // zit al in de offerte
    const bestaand = opties.find(o => o.sleutel === 'optie:groepenkast')
    if (bestaand) { bestaand.reden = `${bestaand.reden}; ${reden}`; return }
    if (!gkBruikbaar) waarschuwingen.push(TEKST.waarschuwingOptieZonderPrijs)
    const indicatie = gkBruikbaar ? pakketIndicatie(gkBruikbaar.regels).verkoop : 0
    opties.push({
      sleutel: 'optie:groepenkast', soort: 'optie', ...TEKST.groepenkastOptie,
      meerprijs: indicatie > 0 ? rond2(indicatie) : null, reden,
    })
  }

  // ── c. Meterkast vol ──
  const vrijePlekken = num(vast, 'vrije_plekken')
  const nodig = soort === 'standaard' ? (num(vast, 'extra_groepen') ?? 0) : NODIGE_PLEKKEN[soort]
  if (vrijePlekken !== null && (vrijePlekken === 0 || vrijePlekken < nodig) && !pakketIsGroepenkast) {
    const reden = vrijePlekken === 0 ? 'Geen vrije plekken in de meterkast' : `${vrijePlekken} vrije plek${vrijePlekken === 1 ? '' : 'ken'}, ${nodig} nodig`
    extraRegels.push(extraRegel('uitbreiding', 1, 'st', producten, reden))
    optieGroepenkast(reden)
  }

  // ── d. 1-fase bij een laadpaal van 11 of 22 kW ──
  const vermogen = str(vast, 'vermogen')
  if (soort === 'laadpaal' && str(vast, 'aansluiting') === '1-fase' && vermogen && VERMOGEN_DRIEFASE.includes(vermogen)) {
    uitgangspunten.push({ sleutel: 'up:eenfase', soort: 'uitgangspunt', ...TEKST.eenFaseUitgangspunt, meerprijs: null, reden: '1-fase aansluiting' })
    opties.push({ sleutel: 'optie:verzwaring', soort: 'optie', ...TEKST.verzwaringOptie, meerprijs: null, reden: '1-fase aansluiting' })
    waarschuwingen.push(TEKST.waarschuwingEenFase(vermogen))
  }

  // ── e. Geen of deels aardlek, of een verouderde kast ──
  const aardlek = str(vast, 'aardlek')
  if (aardlek === 'nee' || aardlek === 'deels' || verouderd) {
    const reden = verouderd ? 'Groepenkast verouderd' : aardlek === 'nee' ? 'Geen aardlekbeveiliging' : 'Aardlekbeveiliging deels aanwezig'
    optieGroepenkast(reden)
    uitgangspunten.push({ sleutel: 'up:groepenkast', soort: 'uitgangspunt', ...TEKST.groepenkastUitgangspunt, meerprijs: null, reden })
  }

  // ── f. Plek en route uit de vrije tekst ──
  const plekVrij = tekstVan(vrij.plek)
  const plekVast = soort === 'thuisbatterij'
    ? ({ binnen: 'binnen', garage: 'in de garage', buiten: 'buiten' } as Record<string, string>)[str(vast, 'plek') ?? '']
    : soort === 'laadpaal'
      ? ({ gevel: 'aan de gevel', paal: 'op een paal' } as Record<string, string>)[str(vast, 'montage') ?? '']
      : undefined
  const plekTekst = plekVrij || (plekVast ? `${soort === 'laadpaal' ? 'Montage' : 'Plaatsing'} ${plekVast}` : '')
  if (plekTekst) uitgangspunten.push({ sleutel: 'up:plek', soort: 'uitgangspunt', titel: TEKST.plekTitel, tekst: plekTekst, meerprijs: null })
  const route = tekstVan(vrij.kabelroute)
  if (route) {
    const metLengte = !/\d/.test(route) && kabel !== null && kabel > 0 ? `${route}, ca. ${String(kabel).replace('.', ',')} m` : route
    uitgangspunten.push({ sleutel: 'up:kabelroute', soort: 'uitgangspunt', titel: TEKST.kabelrouteTitel, tekst: metLengte, meerprijs: null })
  }
  if (soort === 'laadpaal' && str(vast, 'montage') === 'paal' && pakket) waarschuwingen.push(TEKST.waarschuwingPaal)

  // Pakketregels, -teksten en -werkafspraken
  const pakketRegels = pakket ? pakket.regels.map((r, i) => pakketRegelVoorstel(r, i, aantallen[i] ?? Number(r.aantal))) : []
  // Pakketteksten die de schouwing tegenspreekt: standaard uitgevinkt (met reden)
  const eigenTitels = new Set(uitgangspunten.map(u => u.titel.trim().toLowerCase()))
  const meterkastAnders = str(vast, 'aansluiting') === '1-fase' || extraRegels.some(r => r.sleutel === 'extra:uitbreiding')
  const standaardUit: string[] = []
  const pakketUo: VoorstelTekst[] = (pakket?.uo_items ?? []).map((u, i) => {
    const sleutel = `pakket-uo:${i}`
    const titel = u.titel.trim().toLowerCase()
    const tegen = u.soort !== 'optie' && (
      eigenTitels.has(titel)
      || (titel === TEKST.pakketMeterkastTitel.toLowerCase() && meterkastAnders)
      || (!!plekTekst && TEKST.pakketPlekTitels.some(t => t.toLowerCase() === titel))
    )
    if (tegen) standaardUit.push(sleutel)
    return { ...u, sleutel, ...(tegen ? { reden: TEKST.redenTegenspraak } : {}) }
  })
  const werkafspraken: VoorstelWa[] = (pakket?.wa_items ?? []).map((w, i) => ({ ...w, sleutel: `pakket-wa:${i}` }))

  return {
    soort,
    pakket: pakket ? { id: pakket.id, naam: pakket.naam, seed_sleutel: pakket.seed_sleutel ?? '' } : null,
    aantallen,
    pakketRegels,
    extraRegels,
    // Eerst wat uit de schouwing volgt, dan die van het pakket
    opties: [...opties, ...pakketUo.filter(u => u.soort === 'optie')],
    uitgangspunten: [...uitgangspunten, ...pakketUo.filter(u => u.soort !== 'optie')],
    werkafspraken,
    waarschuwingen,
    standaardUit,
  }
}

/* ---------- Totaal en invoegen ---------- */

export type VoorstelTotaal = { verkoop: number; zonderPrijs: number; regels: number }

/** Totaal ex btw van de aangevinkte regels, met actuele prijzen. */
export function voorstelTotaal(v: Voorstel, uit: Iterable<string> = []): VoorstelTotaal {
  const weg = new Set(uit)
  const regels = [...v.pakketRegels, ...v.extraRegels].filter(r => !weg.has(r.sleutel))
  let verkoop = 0, zonderPrijs = 0
  for (const r of regels) {
    if (!(Number(r.prijs) > 0)) zonderPrijs++
    verkoop += r.aantal * Number(r.prijs ?? 0)
  }
  return { verkoop: rond2(verkoop), zonderPrijs, regels: regels.length }
}

/** Interne markering van een regel die uit de schouwing komt (nooit naar PDF, portaal of mail). */
export const BRON_SCHOUWING = 'schouwing'

const sleutelRegel = (r: { omschrijving?: unknown }) => String(r.omschrijving ?? '').trim().toLowerCase()
const sleutelUo = (i: UoItem) => `${i.soort === 'optie' ? 'optie' : 'uitgangspunt'}\u0000${i.titel.trim()}\u0000${i.tekst.trim()}`
const sleutelWa = (i: { omschrijving?: string; toelichting?: string }) => `${(i.omschrijving ?? '').trim()}\u0000${(i.toelichting ?? '').trim()}`

function alleenLegeStartregel(regels: RegelItem[]): boolean {
  return regels.length === 1 && !String(regels[0]?.omschrijving ?? '').trim() && !Number(regels[0]?.prijs) && !regels[0]?.product_id
}

export type SchouwingInvoeg = {
  regels: RegelItem[]
  uoItems: UoItem[]
  waItems: PakketWaItem[]
  nieuweRegels: RegelItem[]
  nieuweUo: UoItem[]
  nieuweWa: PakketWaItem[]
  /** Aantal overgeslagen omdat dezelfde tekst er al stond */
  overgeslagen: number
  /** Pakket gebruikt (minstens één pakketregel, -tekst of -werkafspraak aangevinkt) */
  pakketGebruikt: boolean
}

/**
 * Zet het voorstel in een offerte: alleen toevoegen, nooit vervangen. Regels, uitgangspunten, opties en
 * werkafspraken waarvan dezelfde tekst al in de offerte staat, worden overgeslagen. Nieuwe regels krijgen
 * de interne markering bron: 'schouwing'. Geen prijs = 0: "Nog N prijzen invullen" blokkeert dan het versturen.
 */
export function voorstelInvoegen(opts: {
  voorstel: Voorstel
  uit?: Iterable<string>
  regels: RegelItem[]
  uoItems: UoItem[]
  waItems: PakketWaItem[]
}): SchouwingInvoeg {
  const { voorstel } = opts
  const weg = new Set(opts.uit ?? [])
  let overgeslagen = 0

  const basis = alleenLegeStartregel(opts.regels) ? [] : opts.regels
  const bestaandeRegels = new Set(basis.map(sleutelRegel))
  const nieuweRegels: RegelItem[] = []
  for (const r of [...voorstel.pakketRegels, ...voorstel.extraRegels]) {
    if (weg.has(r.sleutel)) continue
    const k = sleutelRegel(r)
    if (k && bestaandeRegels.has(k)) { overgeslagen++; continue }
    bestaandeRegels.add(k)
    const regel: RegelItem = {
      omschrijving: r.omschrijving,
      beschrijving: r.beschrijving ?? '',
      aantal: r.aantal,
      prijs: r.prijs === null ? 0 : rond2(r.prijs),
      btw: r.btw,
      bron: BRON_SCHOUWING,
    }
    if (r.product_id != null) {
      regel.product_id = r.product_id
      if (r.inkoop_ex !== null) regel.inkoop_ex = r.inkoop_ex
    }
    nieuweRegels.push(regel)
  }

  const bestaandUo = new Set(opts.uoItems.map(sleutelUo))
  const nieuweUo: UoItem[] = []
  for (const t of [...voorstel.uitgangspunten, ...voorstel.opties]) {
    if (weg.has(t.sleutel)) continue
    const item: UoItem = { soort: t.soort, titel: t.titel, tekst: t.tekst, meerprijs: t.soort === 'optie' ? t.meerprijs : null }
    const k = sleutelUo(item)
    if (bestaandUo.has(k)) { overgeslagen++; continue }
    bestaandUo.add(k)
    nieuweUo.push(item)
  }

  const bestaandWa = new Set(opts.waItems.map(sleutelWa))
  const nieuweWa: PakketWaItem[] = []
  for (const w of voorstel.werkafspraken) {
    if (weg.has(w.sleutel)) continue
    const item: PakketWaItem = { omschrijving: w.omschrijving, door: w.door, toelichting: w.toelichting }
    const k = sleutelWa(item)
    if (bestaandWa.has(k)) { overgeslagen++; continue }
    bestaandWa.add(k)
    nieuweWa.push(item)
  }

  const pakketGebruikt = !!voorstel.pakket && [
    ...voorstel.pakketRegels.map(r => r.sleutel),
    ...[...voorstel.uitgangspunten, ...voorstel.opties].filter(t => t.sleutel.startsWith('pakket-')).map(t => t.sleutel),
    ...voorstel.werkafspraken.map(w => w.sleutel),
  ].some(k => !weg.has(k))

  return {
    regels: [...basis, ...nieuweRegels],
    uoItems: [...opts.uoItems, ...nieuweUo],
    waItems: [...opts.waItems, ...nieuweWa],
    nieuweRegels, nieuweUo, nieuweWa, overgeslagen, pakketGebruikt,
  }
}

/** Komt deze offerteregel uit de schouwing? (alleen voor het label in de editor) */
export function isUitSchouwing(r: { bron?: unknown } | null | undefined): boolean {
  return r?.bron === BRON_SCHOUWING
}
