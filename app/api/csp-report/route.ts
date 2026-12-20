import { NextRequest, NextResponse } from 'next/server'
import { rateLimit } from '@/lib/security'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Ontvangt CSP-overtredingen (Content-Security-Policy-Report-Only → report-uri) en logt ze beknopt.
// Geen persoonsgegevens: geen IP, geen cookies, geen querystrings of fragmenten (daar kunnen tokens in staan).

const MAX_BYTES = 8 * 1024

/** Alleen herkomst + pad, zonder query/fragment; tokens in het pad (/offerte/<token>) worden gemaskeerd */
function kaal(u: unknown): string {
  if (typeof u !== 'string' || !u) return ''
  if (!/^https?:/i.test(u)) return u.slice(0, 40) // 'inline', 'eval', 'data', 'blob', ...
  try {
    const url = new URL(u)
    const pad = url.pathname
      .split('/')
      .map(seg => (seg.length >= 16 ? ':token' : seg))
      .join('/')
    return `${url.origin}${pad}`.slice(0, 200)
  } catch {
    return ''
  }
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'onbekend'
  if (!rateLimit(`csp:${ip}`, 30, 60_000)) return new NextResponse(null, { status: 429 })

  const lengte = Number(req.headers.get('content-length') ?? 0)
  if (lengte > MAX_BYTES) return new NextResponse(null, { status: 413 })

  try {
    const tekst = (await req.text()).slice(0, MAX_BYTES)
    const data = JSON.parse(tekst)
    // report-uri: { "csp-report": {...} }; Reporting API: [{ type, body: {...} }]
    const meldingen: any[] = Array.isArray(data) ? data.map(r => r?.body ?? {}) : [data?.['csp-report'] ?? {}]
    for (const m of meldingen.slice(0, 5)) {
      console.warn('[csp]', JSON.stringify({
        richtlijn: String(m['effective-directive'] ?? m.effectiveDirective ?? m['violated-directive'] ?? '').slice(0, 40),
        geblokkeerd: kaal(m['blocked-uri'] ?? m.blockedURL),
        pagina: kaal(m['document-uri'] ?? m.documentURL),
        bron: kaal(m['source-file'] ?? m.sourceFile),
        regel: Number(m['line-number'] ?? m.lineNumber) || undefined,
        modus: String(m.disposition ?? '').slice(0, 10),
      }))
    }
  } catch {
    // ongeldige melding: negeren
  }
  return new NextResponse(null, { status: 204 })
}
