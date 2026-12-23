import { NextRequest, NextResponse } from 'next/server'
import { jwtVerify } from 'jose'
import { STRENG_AFDWINGEN, isBestandRoute, maakNonce, strengeCsp } from '@/lib/csp'

// Routes volledig publiek toegankelijk (geen sessie vereist)
const PUBLIC_PATHS = [
  '/login',
  '/api/auth/login',
  '/api/auth/logout',
  '/api/webhooks',
  '/offerte',
  '/werkafspraak',
  '/api/offertes/accepteren',
  '/sw.js',                  // service worker voor pushmeldingen
  '/robots.txt',             // zoekmachine-instructies (zie app/robots.ts)
  // PWA-manifest (alleen naam, iconen, snelkoppelingen). Next 16 zet crossorigin="use-credentials" niet in
  // elke omgeving op de manifest-link (lokaal `next start` niet); zonder cookie mag het manifest dus niet naar /login.
  '/manifest.webmanifest',
  '/api/offertes/geopend',  // offertepagina meldt eerste opening (alleen token)
  '/api/afspraken/accepteren',
  '/klant/login',
  '/api/klant/login',
  '/klant/geen-toegang',
  '/api/moneybird/webhook', // Moneybird betaal-status webhook (geen sessie)
  '/api/cron',              // Vercel Cron (geen sessie); de routes controleren zelf CRON_SECRET (zonder secret: 401)
  '/api/bot',               // Alleen-lezen bot-API; de route controleert zelf de BOT_API_KEY
  '/api/csp-report',        // CSP-overtredingsmeldingen van de browser (geen sessie; rate-limited)
  '/api/bestanden',         // Geüploade bestanden; de route controleert zelf sessie, klantsessie of ondertekende link
  // Openbare bedrijfspagina's (vereist door o.a. Rabo Smart Pay op het verkooppunt)
  '/voorwaarden',
  '/privacy',
  '/terugbetaling',
  '/contact',
  // Betaallink per factuur (token in de URL) en het starten van een betaling
  '/betalen',
  '/api/betalen',
]

// Routes die een klant-sessie vereisen (ozvolt_klant cookie)
const KLANT_PATHS = [
  '/klant/',           // alle klantportaal pagina's
  '/api/klant/profiel',
  '/api/klant/groenverklaring',
  '/api/klant/rapport/tekenen',
  '/api/klant/meerwerk/accepteren',
]

// Controleert of het pad een klant-betaallink is: /api/facturen/[id]/betaal-link
function isKlantBetaalLink(pathname: string) {
  return /^\/api\/facturen\/\d+\/betaal-link$/.test(pathname)
}

// PDF-routes: toegankelijk met admin-sessie óf klant-sessie (eigendom wordt in de route gecontroleerd)
function isPdfRoute(pathname: string) {
  return /^\/api\/(offertes|facturen)\/\d+\/pdf$/.test(pathname)
}

// Exacte match of een sub-pad — '/offerte' mag niet '/offertes' openzetten
function matchPad(pathname: string, p: string) {
  return pathname === p || pathname.startsWith(p.endsWith('/') ? p : p + '/')
}

const SESSION_COOKIE = 'ozvolt_crm_session'

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl

  const isStaticFile = /\.(png|jpg|jpeg|gif|svg|webp|ico|woff|woff2|ttf)$/i.test(pathname)
  const isPublic = isStaticFile || PUBLIC_PATHS.some(p => matchPad(pathname, p))

  // Nonce per verzoek: Next.js leest hem uit de CSP-requestheader en zet hem op zijn eigen <script>-tags;
  // app/layout.tsx leest x-nonce voor het inline themascript.
  const nonce = maakNonce()
  const streng = strengeCsp(nonce, pathname)
  const reqHeaders = new Headers(req.headers)
  reqHeaders.set('x-nonce', nonce)
  // Pad ook als requestheader: app/layout.tsx en app/not-found.tsx lezen het via headers()
  reqHeaders.set('x-pathname', pathname)
  // Alleen een kanaal naar Next.js (requestheader, gaat niet naar de browser); wat de browser afdwingt staat hieronder
  reqHeaders.set('content-security-policy', streng)

  const res = NextResponse.next({ request: { headers: reqHeaders } })
  res.headers.set('x-pathname', pathname)
  // Let op: Next.js neemt CSP-responseheaders uit de proxy ook over in de request (en leest daar de
  // nonce uit). Zet hier dus alleen beleid mét deze nonce; de vaste basisregels staan in next.config.mjs.
  if (isBestandRoute(pathname)) {
    // geen document-CSP op gestreamde bestanden (zie lib/csp.ts)
  } else if (STRENG_AFDWINGEN) {
    res.headers.set('Content-Security-Policy', `${streng}; upgrade-insecure-requests; report-uri /api/csp-report`)
  } else {
    res.headers.set('Content-Security-Policy-Report-Only', `${streng}; report-uri /api/csp-report`)
  }

  if (isPublic) return res

  // Klantportaal routes — alleen ozvolt_klant cookie vereist
  const isKlantRoute =
    pathname === '/klant' ||
    KLANT_PATHS.some(p => matchPad(pathname, p)) ||
    isKlantBetaalLink(pathname) ||
    (isPdfRoute(pathname) && !req.cookies.get(SESSION_COOKIE) && !!req.cookies.get('ozvolt_klant'))

  if (isKlantRoute) {
    const klantToken = req.cookies.get('ozvolt_klant')?.value
    if (!klantToken) {
      // API call → 401, paginabezoek → redirect
      if (pathname.startsWith('/api/')) {
        return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
      }
      return NextResponse.redirect(new URL('/klant/geen-toegang', req.url))
    }
    return res
  }

  // CRM routes — JWT sessie vereist
  const token = req.cookies.get(SESSION_COOKIE)?.value
  const isApi = pathname.startsWith('/api/')
  if (!token) {
    // API-aanroep → 401 JSON (geen loginpagina-HTML met 200), paginabezoek → naar login
    if (isApi) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
    return NextResponse.redirect(new URL('/login', req.url))
  }

  try {
    // Zelfde sleutel als lib/session.ts; in productie zonder SESSION_SECRET nooit een bekende fallback accepteren
    const s = process.env.SESSION_SECRET
    if (!s && process.env.NODE_ENV === 'production') throw new Error('SESSION_SECRET ontbreekt')
    const secret = new TextEncoder().encode(s || 'dev-secret-change-in-production-min-32-chars!!')
    await jwtVerify(token, secret)
    return res
  } catch {
    if (isApi) {
      const fout = NextResponse.json({ error: 'Sessie verlopen' }, { status: 401 })
      fout.cookies.delete(SESSION_COOKIE)
      return fout
    }
    const redirect = NextResponse.redirect(new URL('/login', req.url))
    redirect.cookies.delete(SESSION_COOKIE)
    return redirect
  }
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icons|.*\\.png|.*\\.jpg|.*\\.jpeg|.*\\.svg|.*\\.webp|.*\\.gif).*)'],
}
