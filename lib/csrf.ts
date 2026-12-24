/**
 * CSRF-bescherming voor POST/PUT/PATCH/DELETE: de Origin (of anders de Referer) moet dezelfde
 * host zijn als het verzoek. Aanvulling op de cookies met SameSite=Lax. Puur bestand (proxy.ts + tests).
 */
export const SCHRIJF_METHODES = ['POST', 'PUT', 'PATCH', 'DELETE']

/** Paden zonder browser-cookie (eigen handtekening of sleutel): geen Origin-check. */
export const CSRF_UITGEZONDERD = [
  '/api/webhooks',          // Rabo/Tikkie: handtekening
  '/api/moneybird/webhook', // Moneybird: haalt de status zelf opnieuw op
  '/api/csp-report',        // browser stuurt rapporten zonder Origin
  '/api/bot',               // API-sleutel, geen cookie
  '/api/cron',              // CRON_SECRET
]

function hostVan(url: string | null): string | null {
  if (!url || url === 'null') return null
  try {
    return new URL(url).host.toLowerCase()
  } catch {
    return null
  }
}

/**
 * true = toegestaan. Ontbreken Origin én Referer (geen browser, of een oude client), dan is het
 * toegestaan: een browser stuurt bij een cross-site POST altijd een Origin.
 */
export function zelfdeHerkomst(h: Headers, verzoekHost: string): boolean {
  const toegestaan = new Set(
    [verzoekHost, h.get('host'), h.get('x-forwarded-host')?.split(',')[0]]
      .filter((x): x is string => !!x)
      .map(x => x.trim().toLowerCase()),
  )
  const origin = h.get('origin')
  if (origin !== null) {
    const host = hostVan(origin)
    return !!host && toegestaan.has(host)
  }
  const referer = h.get('referer')
  if (referer) {
    const host = hostVan(referer)
    return !!host && toegestaan.has(host)
  }
  return true
}

export function csrfNodig(pathname: string, method: string): boolean {
  if (!SCHRIJF_METHODES.includes(method)) return false
  return !CSRF_UITGEZONDERD.some(p => pathname === p || pathname.startsWith(p + '/'))
}
