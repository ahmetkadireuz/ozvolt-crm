/** @type {import('next').NextConfig} */
const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  // Eigen browsing-context-groep: andere sites die het CRM in een venster openen krijgen geen window-handle.
  // Vensters die het CRM zelf opent (PDF, klantportaal) zijn same-origin en werken gewoon.
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
]

const nextConfig = {
  async headers() {
    return [
      { source: '/(.*)', headers: securityHeaders },
      // Afgedwongen basis-CSP (zeker veilig). Het volledige beleid met nonce zet middleware.ts — zie lib/csp.ts.
      // Niet op /api/bestanden/<id> (gestreamde afbeelding/pdf, geen HTML; X-Frame-Options blijft wel gelden).
      {
        source: '/((?!api/bestanden/).*)',
        headers: [{ key: 'Content-Security-Policy', value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'" }],
      },
      {
        source: '/klant/:path*',
        headers: [
          { key: 'Cache-Control', value: 'no-store, no-cache, must-revalidate' },
        ],
      },
    ]
  },
  serverExternalPackages: ['@neondatabase/serverless'],
  experimental: {
    // Geen client-side cache van dynamische pagina's (Next 14 bewaart ze standaard 30 s):
    // na een betaling of statuswijziging moeten Vandaag, Cijfers en Boekhouding direct kloppen.
    staleTimes: { dynamic: 0 },
  },
}

export default nextConfig
