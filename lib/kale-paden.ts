// Paden zonder CRM-zijbalk/-document: hun eigen layout (klantportaal, (publiek)) zet <html>/<body>.
// Gedeeld door app/layout.tsx en app/not-found.tsx, zodat elke pagina precies één <html>/<body> heeft.

export const OPENBAAR = ['/voorwaarden', '/privacy', '/terugbetaling', '/contact', '/betalen/']
export const NO_SIDEBAR_PATHS = ['/login', '/api', '/offerte/', '/werkafspraak/', '/klant', '/rapporten/', ...OPENBAAR]
export const BARE_PATHS = ['/offerte/', '/werkafspraak/', '/klant', '/rapporten/', ...OPENBAAR] // volledig kaal — eigen layout

// Segment-bewust vergelijken: '/klant' is het klantportaal (/klant, /klant/...), maar NIET
// '/klanten'. Met een kale startsWith viel /klanten/<id> onder het klantportaal, kreeg de
// pagina geen <html>/<body>/zijbalk en crashte React bij router.refresh() (klant opslaan).
export function opPad(pathname: string, p: string): boolean {
  if (p.endsWith('/')) return pathname.startsWith(p)
  return pathname === p || pathname.startsWith(p + '/')
}

export function isKaalPad(pathname: string): boolean {
  return BARE_PATHS.some(p => opPad(pathname, p))
}

export function heeftZijbalk(pathname: string): boolean {
  return !NO_SIDEBAR_PATHS.some(p => opPad(pathname, p))
}
