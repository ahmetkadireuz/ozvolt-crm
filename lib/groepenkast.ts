// Gedeeld model voor de meterkast-tekening van de groepenverklaring.
// Gebruikt door het formulier (indelen) en door het document (tekenen + groepenlijst).

export type KastSoort = 'hoofdschakelaar' | 'aardlek' | 'automaat' | 'kookgroep' | 'aardlekautomaat' | 'leeg'

export type KastComponent = {
  id: string
  soort: KastSoort
  nummer: string
  omschrijving: string
  waarde: string
}

export type Kast = KastComponent[][] // rijen (DIN-rails) van boven naar beneden

export const RIJ_MODULES = 12 // standaard DIN-rail in een woningkast
export const MAX_RIJEN = 6
export const MAX_PER_RIJ = 24

export const SOORTEN: Record<KastSoort, { label: string; kort: string; breedte: number; waarde: string }> = {
  hoofdschakelaar: { label: 'Hoofdschakelaar', kort: 'Hoofdsch.', breedte: 2, waarde: '40 A' },
  aardlek:         { label: 'Aardlekschakelaar', kort: 'Aardlek', breedte: 2, waarde: '40 A / 30 mA' },
  automaat:        { label: 'Automaat', kort: 'Groep', breedte: 1, waarde: 'B16' },
  kookgroep:       { label: 'Kookgroep', kort: 'Kookgroep', breedte: 2, waarde: '2× B16' },
  aardlekautomaat: { label: 'Aardlekautomaat', kort: 'Aardlekaut.', breedte: 2, waarde: 'B16 / 30 mA' },
  leeg:            { label: 'Lege plek', kort: 'Leeg', breedte: 1, waarde: '' },
}

export const SOORT_VOLGORDE: KastSoort[] = ['hoofdschakelaar', 'aardlek', 'automaat', 'kookgroep', 'aardlekautomaat', 'leeg']

export function isSoort(v: unknown): v is KastSoort {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(SOORTEN, v)
}

export const isGroep = (s: KastSoort) => s === 'automaat' || s === 'kookgroep' || s === 'aardlekautomaat'

export function rijBreedte(rij: KastComponent[]) {
  return rij.reduce((som, c) => som + SOORTEN[c.soort].breedte, 0)
}

let teller = 0
export function nieuwId() {
  teller += 1
  return `c${Date.now().toString(36)}${teller}`
}

export function maakComponent(soort: KastSoort, extra: Partial<KastComponent> = {}): KastComponent {
  return { id: nieuwId(), soort, nummer: '', omschrijving: '', waarde: SOORTEN[soort].waarde, ...extra }
}

// Nummert in de volgorde van de kast: groepen 1, 2, 3…, aardlekken A1, A2…, hoofdschakelaar HS.
export function automatischNummeren(kast: Kast): Kast {
  let groep = 0, aardlek = 0, hs = 0
  const aantalHs = kast.flat().filter(c => c.soort === 'hoofdschakelaar').length
  return kast.map(rij => rij.map(c => {
    if (c.soort === 'leeg') return { ...c, nummer: '' }
    if (c.soort === 'hoofdschakelaar') { hs += 1; return { ...c, nummer: aantalHs > 1 ? `HS${hs}` : 'HS' } }
    if (c.soort === 'aardlek') { aardlek += 1; return { ...c, nummer: `A${aardlek}` } }
    groep += 1
    return { ...c, nummer: String(groep) }
  }))
}

// Voorstel voor het nummer van een nieuw component, zonder de rest te hernummeren.
export function volgendNummer(kast: Kast, soort: KastSoort): string {
  const alle = kast.flat()
  if (soort === 'leeg') return ''
  if (soort === 'hoofdschakelaar') return alle.some(c => c.nummer === 'HS') ? '' : 'HS'
  if (soort === 'aardlek') {
    const hoogste = Math.max(0, ...alle.map(c => /^A(\d+)$/.exec(c.nummer)).map(m => (m ? Number(m[1]) : 0)))
    return `A${hoogste + 1}`
  }
  const hoogste = Math.max(0, ...alle.map(c => (/^\d+$/.test(c.nummer) ? Number(c.nummer) : 0)))
  return String(hoogste + 1)
}

export type Startindeling = { id: string; label: string; aansluiting: '1-fase' | '3-fase'; maak: () => Kast }

const aut = (n: number) => Array.from({ length: n }, () => maakComponent('automaat'))

export const STARTINDELINGEN: Startindeling[] = [
  {
    id: '1f', label: '1-fase · 2 aardlekken · 8 groepen', aansluiting: '1-fase',
    maak: () => automatischNummeren([
      [maakComponent('hoofdschakelaar'), maakComponent('aardlek'), ...aut(4)],
      [maakComponent('aardlek'), ...aut(4)],
    ]),
  },
  {
    id: '3f', label: '3-fase · 3 aardlekken · 12 groepen', aansluiting: '3-fase',
    maak: () => automatischNummeren([
      [maakComponent('hoofdschakelaar', { waarde: '40 A 4-polig' }), maakComponent('aardlek', { waarde: '40 A / 30 mA 4-polig' }), ...aut(4)],
      [maakComponent('aardlek', { waarde: '40 A / 30 mA 4-polig' }), ...aut(4)],
      [maakComponent('aardlek', { waarde: '40 A / 30 mA 4-polig' }), ...aut(4)],
    ]),
  },
  { id: 'leeg', label: 'Lege kast', aansluiting: '1-fase', maak: () => [[]] },
]

// "4102ed" → "4102 ED"; iets dat geen Nederlandse postcode is blijft zoals ingevuld.
export function formatPostcode(invoer: string): string {
  const s = String(invoer ?? '').trim()
  const m = /^(\d{4})\s*([a-zA-Z]{2})$/.exec(s)
  return m ? `${m[1]} ${m[2].toUpperCase()}` : s
}

// Invoer uit de browser opschonen: alleen bekende soorten, tekst begrensd, aantallen begrensd.
export function leesKast(invoer: unknown): Kast {
  if (!Array.isArray(invoer)) return []
  const tekst = (v: unknown, max: number) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : '')
  return invoer.slice(0, MAX_RIJEN).map((rij, r) =>
    (Array.isArray(rij) ? rij : []).slice(0, MAX_PER_RIJ)
      .filter(c => c && typeof c === 'object' && isSoort((c as any).soort))
      .map((c: any, i): KastComponent => ({
        id: `r${r}c${i}`,
        soort: c.soort,
        nummer: tekst(c.nummer, 6),
        omschrijving: tekst(c.omschrijving, 120),
        waarde: tekst(c.waarde, 40),
      })),
  )
}
