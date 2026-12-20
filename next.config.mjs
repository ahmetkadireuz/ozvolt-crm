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
  // Afgedwongen basis-CSP (zeker veilig). Het volledige beleid met nonce zet middleware.ts — zie lib/csp.ts
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'" },
]

const nextConfig = {
  async headers() {
    return [
      { source: '/(.*)', headers: securityHeaders },
      {
        source: '/klant/:path*',
        headers: [
          { key: 'Cache-Control', value: 'no-store, no-cache, must-revalidate' },
        ],
      },
    ]
  },
  serverExternalPackages: ['@neondatabase/serverless'],
}

export default nextConfig
