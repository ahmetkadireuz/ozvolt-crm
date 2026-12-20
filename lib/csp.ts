// Content-Security-Policy voor het CRM (gebruikt door proxy.ts — vóór Next.js 16 middleware.ts; draait op de Node.js-runtime).
//
// Twee lagen:
//  1. AFGEDWONGEN (Content-Security-Policy, statisch in next.config.mjs): alleen regels waarvan zeker
//     is dat niets breekt — geen inbedding in frames (clickjacking), geen <object>/<embed>, geen <base>-kaping.
//  2. RAPPORTEREND (Content-Security-Policy-Report-Only): het volledige strenge beleid met een
//     nonce per verzoek. Overtredingen worden gemeld aan /api/csp-report en blokkeren nog niets.
//     Zodra de meldingen een tijd stil zijn, kan STRENG_AFDWINGEN op true (zie PR-beschrijving).

export const STRENG_AFDWINGEN = false

/** Routes die zelf een HTML-document opbouwen met inline onclick/onerror (afdrukweergave) */
export function isHtmlDocumentRoute(pathname: string) {
  return /^\/api\/(offertes|facturen|afspraken)\/\d+\/pdf$/.test(pathname) || pathname === '/api/groepenverklaring'
}

const GOOGLE_FONTS_CSS = 'https://fonts.googleapis.com'
const GOOGLE_FONTS_FILES = 'https://fonts.gstatic.com'
// Geüploade bestanden komen via /api/bestanden/<id> van het eigen domein ('self').
// Het openbare Blob-domein is alleen nog nodig voor oude URL's in de database, zolang de migratie in
// Instellingen → Bestanden niet gedraaid is; daarna kan het eruit. Portaaldomein: logo's in pdf/mail-HTML.
const AFBEELDINGEN = ['https://*.public.blob.vercel-storage.com', 'https://portaal.ozvoltelektro.nl']

/** /api/bestanden/<id>: streamt een afbeelding of pdf zelf (geen HTML, nosniff, alleen gecontroleerde types).
 *  Geen document-CSP op die respons: Chrome's pdf-viewer kan haperen op object-src 'none' van de pdf zelf. */
export function isBestandRoute(pathname: string) {
  return pathname.startsWith('/api/bestanden/')
}
// Rabo Smart Pay: /api/betalen/<token> antwoordt op de formulier-POST met een 303 naar de Rabo-checkout.
// Browsers toetsen form-action ook op die doorverwijzing.
const RABO_CHECKOUT = 'https://*.rabobank.nl'

export function maakNonce() {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s)
}

/** Het volledige strenge beleid */
export function strengeCsp(nonce: string, pathname: string) {
  const dev = process.env.NODE_ENV !== 'production'
  const htmlDocument = isHtmlDocumentRoute(pathname)

  // Afdrukweergaven (HTML uit een API-route) gebruiken inline onclick/onerror; daar geen nonce
  // (een nonce zet 'unsafe-inline' uit). Die HTML bevat alleen door de server ge-escapete gegevens.
  const scriptSrc = htmlDocument
    ? ["'self'", "'unsafe-inline'"]
    : ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(dev ? ["'unsafe-eval'"] : [])]

  const regels: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': scriptSrc,
    // Inline style-attributen en <style>-blokken worden veel gebruikt (React style={{}} in SSR-HTML)
    'style-src': ["'self'", "'unsafe-inline'", GOOGLE_FONTS_CSS],
    'font-src': ["'self'", GOOGLE_FONTS_FILES, 'data:'],
    'img-src': ["'self'", 'data:', 'blob:', ...AFBEELDINGEN],
    'connect-src': ["'self'", ...(dev ? ['ws:'] : [])],
    'worker-src': ["'self'"],
    'manifest-src': ["'self'"],
    'media-src': ["'self'", 'blob:'],
    'frame-src': ["'none'"],
    'form-action': ["'self'", RABO_CHECKOUT],
    'frame-ancestors': ["'none'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
  }
  return Object.entries(regels).map(([k, v]) => `${k} ${v.join(' ')}`).join('; ')
}
