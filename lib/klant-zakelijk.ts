/* ============================================================
   Zakelijke klantgegevens (KvK, btw-nummer, contactpersoon) en
   gescheiden adresvelden. Pure functies: ook bruikbaar in client-
   componenten. De database-kant staat in lib/klant-gegevens.ts.

   Adres: `locatie` blijft het veld dat overal in het CRM gebruikt wordt
   (lijsten, zoeken, bot-API "plaats"). Zijn adres/postcode/plaats
   ingevuld, dan wordt `locatie` daaruit samengesteld, zodat alle
   bestaande schermen blijven werken en oude data niet verloren gaat.
   ============================================================ */

export type KlantVelden = {
  naam?: string | null
  type?: string | null
  locatie?: string | null
  adres?: string | null
  postcode?: string | null
  plaats?: string | null
  kvk_nummer?: string | null
  btw_nummer?: string | null
  contactpersoon?: string | null
}

/** Wat een offerte of factuur over de klant toont (adresblok). */
export type KlantBlok = {
  zakelijk: boolean
  naam: string
  /** "t.a.v." — alleen bij zakelijke klanten met een contactpersoon */
  tav: string | null
  adresRegels: string[]
  kvk: string | null
  btw: string | null
}

const t = (s: unknown) => String(s ?? '').trim()

export function isZakelijk(k: { type?: string | null } | null | undefined): boolean {
  return k?.type === 'Zakelijk'
}

/** KvK-nummer: alleen cijfers. */
export function normKvk(s: unknown): string {
  return t(s).replace(/\D/g, '')
}

export function kvkGeldig(s: unknown): boolean {
  return /^\d{8}$/.test(normKvk(s))
}

/** Btw-nummer: hoofdletters, zonder spaties en punten (NL000000000B00). */
export function normBtw(s: unknown): string {
  return t(s).toUpperCase().replace(/[\s.\-]/g, '')
}

/** Nederlands btw-id: NL + 9 cijfers + B + 2 cijfers. Zachte controle (alleen een waarschuwing). */
export function btwGeldig(s: unknown): boolean {
  return /^NL\d{9}B\d{2}$/.test(normBtw(s))
}

/** Postcode als "1234 AB" (anders ongewijzigd). */
export function normPostcode(s: unknown): string {
  const v = t(s).toUpperCase()
  const m = v.replace(/\s+/g, '').match(/^(\d{4})([A-Z]{2})$/)
  return m ? `${m[1]} ${m[2]}` : v
}

/** "Boomkamp 17, 4191 AB Geldermalsen" uit de losse velden, of null als alles leeg is. */
export function samengesteldeLocatie(k: { adres?: string | null; postcode?: string | null; plaats?: string | null }): string | null {
  const regel2 = [normPostcode(k.postcode), t(k.plaats)].filter(Boolean).join(' ')
  const s = [t(k.adres), regel2].filter(Boolean).join(', ')
  return s || null
}

/**
 * Best-effort splitsen van een oude vrije `locatie` ("Boomkamp 17, Geldermalsen" of
 * "Boomkamp 17, 4191 AB Geldermalsen") om het formulier voor te vullen. Lukt het niet,
 * dan komt alles in `adres`.
 */
export function splitsLocatie(locatie: unknown): { adres: string; postcode: string; plaats: string } {
  const s = t(locatie)
  if (!s) return { adres: '', postcode: '', plaats: '' }
  const delen = s.split(',').map(d => d.trim()).filter(Boolean)
  if (delen.length === 2) {
    const m = delen[1].match(/^(\d{4}\s?[A-Za-z]{2})\s+(.+)$/)
    if (m) return { adres: delen[0], postcode: normPostcode(m[1]), plaats: m[2] }
    if (!/\d/.test(delen[1])) return { adres: delen[0], postcode: '', plaats: delen[1] }
  }
  return { adres: s, postcode: '', plaats: '' }
}

/** Adresregels voor documenten: losse velden als die er zijn, anders de oude `locatie`. */
export function klantAdresRegels(k: KlantVelden | null | undefined): string[] {
  if (!k) return []
  const regel2 = [normPostcode(k.postcode), t(k.plaats)].filter(Boolean).join(' ')
  const los = [t(k.adres), regel2].filter(Boolean)
  if (los.length) return los
  return t(k.locatie) ? [t(k.locatie)] : []
}

export function maakKlantBlok(k: KlantVelden | null | undefined, naamFallback?: string | null): KlantBlok {
  const zakelijk = isZakelijk(k)
  return {
    zakelijk,
    naam: t(k?.naam) || t(naamFallback),
    tav: zakelijk ? t(k?.contactpersoon) || null : null,
    adresRegels: klantAdresRegels(k),
    kvk: zakelijk ? normKvk(k?.kvk_nummer) || null : null,
    btw: zakelijk ? normBtw(k?.btw_nummer) || null : null,
  }
}

/** Platte tekst van het adresblok (mail, PDF): elke regel apart. */
export function klantBlokRegels(b: KlantBlok): string[] {
  return [
    b.naam,
    b.tav ? `t.a.v. ${b.tav}` : '',
    ...b.adresRegels,
    b.kvk ? `KvK ${b.kvk}` : '',
    b.btw ? `Btw ${b.btw}` : '',
  ].filter(Boolean)
}

/** Voor- en achternaam uit "Robert Suge" (Moneybird-contact). */
export function splitsNaam(naam: unknown): { voornaam: string; achternaam: string } {
  const delen = t(naam).split(/\s+/).filter(Boolean)
  if (delen.length <= 1) return { voornaam: delen[0] ?? '', achternaam: '' }
  return { voornaam: delen[0], achternaam: delen.slice(1).join(' ') }
}
