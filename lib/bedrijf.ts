/* ============================================================
   Bedrijfsgegevens op één plek (footer, openbare pagina's,
   voorwaarden). KVK/BTW/e-mail/telefoon staan ook op PDF en mail.
   Adres staat nergens in de code: alleen tonen als BEDRIJF_ADRES
   is ingesteld (bewust geen verzonnen adres).
   ============================================================ */

export const BEDRIJF_INFO = {
  naam: 'Ozvolt Elektrotechniek',
  rechtsvorm: 'eenmanszaak',
  kvk: '99837366',
  btw: 'NL005413208B33',
  email: 'info@ozvoltelektro.nl',
  emailFinancien: 'financien@ozvoltelektro.nl',
  website: 'https://ozvoltelektro.nl',
  portaal: 'https://portaal.ozvoltelektro.nl',
}

/** Bezoek-/postadres, bv. "Voorbeeldstraat 1, 1234 AB Plaats" — leeg als niet ingesteld */
export function bedrijfAdres(): string {
  return (process.env.BEDRIJF_ADRES ?? '').trim()
}

/** Telefoonnummer zoals getoond; standaard het nummer dat al op offerte/factuur staat */
export function bedrijfTelefoon(): string {
  return (process.env.BEDRIJF_TELEFOON ?? '').trim() || '+31 6 44 99 87 89'
}

/** tel:-link (+31…) */
export function telefoonLink(tel = bedrijfTelefoon()): string {
  const cijfers = tel.replace(/[^\d+]/g, '')
  return `tel:${cijfers.startsWith('0') ? '+31' + cijfers.slice(1) : cijfers}`
}

export const OPENBARE_PAGINAS = [
  { href: '/voorwaarden', label: 'Algemene voorwaarden' },
  { href: '/privacy', label: 'Privacy & cookies' },
  { href: '/terugbetaling', label: 'Terugbetaling' },
  { href: '/contact', label: 'Contact' },
] as const

export const VERSIE_TEKSTEN = 'december 2026'
