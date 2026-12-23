/* ============================================================
   Opvolgen (kaart op Vandaag): kant-en-klare, vriendelijke
   herinneringsteksten voor WhatsApp en mail. Puur bestand: ook
   bruikbaar in clientcomponenten en tests. Er wordt hier niets
   verstuurd; Ahmet opent zelf WhatsApp of zijn mailprogramma.
   ============================================================ */

export type OpvolgSoort = 'offerte' | 'verloopt' | 'factuur'

export type OpvolgItem = {
  /** Unieke sleutel in de lijst */
  sleutel: string
  soort: OpvolgSoort
  /** offerte-id of factuur-id */
  refId: number
  /** Welke log: offerte (verzendlog) of factuur (factuur_log) */
  doc: 'offerte' | 'factuur'
  nummer: string
  klantNaam: string
  plaats: string | null
  telefoon: string | null
  email: string | null
  project: string | null
  klusId: number | null
  /** incl. btw */
  bedrag: number
  /** offerte: dagen sinds versturen; verloopt: dagen tot geldig_tot; factuur: dagen over de vervaldatum */
  dagen: number
  /** Publieke link (offerte accepteren of factuur betalen), of null */
  link: string | null
  /** 'JJJJ-MM-DD': geldig tot (offerte) of vervaldatum (factuur) */
  datum: string | null
  /** Offerte geopend door de klant (OfferteGeopendMelder), ISO-tijd of null */
  geopendOp: string | null
  /** Laatst herinnerd (WhatsApp/mail via Opvolgen), ISO-tijd of null */
  laatstHerinnerd: string | null
  href: string
}

const euro = (n: number) => new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' }).format(n)

function datumNL(sleutel: string | null): string {
  if (!sleutel || !/^\d{4}-\d{2}-\d{2}/.test(sleutel)) return ''
  const [j, m, d] = sleutel.slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(j, m - 1, d, 12)).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', timeZone: 'Europe/Amsterdam' })
}

export function voornaam(naam: string | null | undefined): string {
  return (naam ?? '').trim().split(/\s+/)[0] ?? ''
}

const AFSLUITING = ['', 'Met vriendelijke groet,', 'Ahmet Öz', 'Ozvolt Elektrotechniek']

/** De herinneringstekst (WhatsApp én mail-body). */
export function herinneringTekst(i: Pick<OpvolgItem, 'soort' | 'klantNaam' | 'nummer' | 'project' | 'bedrag' | 'link' | 'datum'>): string {
  const vn = voornaam(i.klantNaam)
  const aanhef = vn ? `Beste ${vn},` : 'Beste klant,'
  const werk = i.project ? ` voor ${i.project.toLowerCase()}` : ''
  if (i.soort === 'factuur') {
    const verval = datumNL(i.datum)
    return [
      aanhef, '',
      `Volgens onze administratie staat factuur ${i.nummer} (${euro(i.bedrag)}) nog open.${verval ? ` De betaaltermijn is op ${verval} verstreken.` : ''}`,
      'Wilt u het bedrag overmaken?',
      ...(i.link ? ['', 'U kunt ook direct betalen via deze link:', i.link] : []),
      '', 'Heeft u inmiddels betaald? Dan kunt u dit bericht als niet verzonden beschouwen.',
      ...AFSLUITING,
    ].join('\n')
  }
  if (i.soort === 'verloopt') {
    const tot = datumNL(i.datum)
    return [
      aanhef, '',
      `Een korte herinnering: offerte ${i.nummer}${werk} is nog geldig${tot ? ` tot ${tot}` : ''}.`,
      ...(i.link ? ['Wilt u er gebruik van maken? U kunt de offerte hier bekijken en digitaal accepteren:', i.link] : ['Wilt u er gebruik van maken? Laat het mij gerust weten.']),
      '', 'Heeft u nog vragen of wilt u iets aanpassen? Dan hoor ik het graag.',
      ...AFSLUITING,
    ].join('\n')
  }
  return [
    aanhef, '',
    `Onlangs heb ik u offerte ${i.nummer}${werk} gestuurd. Ik ben benieuwd of u er al naar heeft kunnen kijken.`,
    ...(i.link ? ['U kunt de offerte hier bekijken en digitaal accepteren:', i.link] : []),
    '', 'Heeft u vragen of wilt u iets aanpassen? Laat het gerust weten.',
    ...AFSLUITING,
  ].join('\n')
}

export function herinneringOnderwerp(i: Pick<OpvolgItem, 'soort' | 'nummer'>): string {
  if (i.soort === 'factuur') return `Herinnering factuur ${i.nummer} — Ozvolt Elektrotechniek`
  return `Uw offerte ${i.nummer} — Ozvolt Elektrotechniek`
}

/** mailto:-link met onderwerp en tekst (opent alleen het mailprogramma, verstuurt niets). */
export function herinneringMailto(i: OpvolgItem): string {
  const q = `subject=${encodeURIComponent(herinneringOnderwerp(i))}&body=${encodeURIComponent(herinneringTekst(i))}`
  return `mailto:${i.email ? encodeURIComponent(i.email).replace(/%40/g, '@') : ''}?${q}`
}
