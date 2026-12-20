export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { Inter } from 'next/font/google'
import localFont from 'next/font/local'
import './globals.css'
import { requireSession, type Rol } from '@/lib/session'
import { sql } from '@/lib/db'
import Sidebar from '@/components/Sidebar'
import MobileFab from '@/components/MobileFab'

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  display: 'swap',
  variable: '--font-inter',
})

// Huisstijl 2026: Outfit (logo, koppen inlogpagina) en JetBrains Mono (kleine labels)
const outfit = localFont({
  src: './fonts/outfit-latin.woff2',
  weight: '100 900',
  display: 'swap',
  variable: '--font-outfit',
})
const mono = localFont({
  src: './fonts/jetbrains-mono-latin.woff2',
  weight: '100 800',
  display: 'swap',
  variable: '--font-mono',
})

export const metadata: Metadata = {
  title: { default: 'Ozvolt CRM', template: '%s — Ozvolt CRM' },
  description: 'Ozvolt Elektrotechniek',
  // Beheergedeelte niet in zoekmachines; openbare pagina's zetten dit zelf weer aan
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
  viewport: 'width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover',
  manifest: '/manifest.webmanifest',
  themeColor: '#1C2A44',
  appleWebApp: {
    capable: true,
    title: 'Ozvolt',
    statusBarStyle: 'black-translucent',
  },
  // Next.js 16 zet bij capable alleen nog mobile-web-app-capable; iOS (beginschermapp) blijft deze tag lezen
  other: { 'apple-mobile-web-app-capable': 'yes' },
  icons: {
    icon: [
      { url: '/favicon.svg?v=3', type: 'image/svg+xml' },
      { url: '/icon-192.png?v=3', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png?v=3', sizes: '512x512', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png?v=3',
  },
}

const THEMA_SCRIPT = `try{var t=localStorage.getItem('ozvolt-thema');if(t==='dark'||t==='light')document.documentElement.setAttribute('data-theme',t)}catch(e){}`

const OPENBAAR = ['/voorwaarden', '/privacy', '/terugbetaling', '/contact', '/betalen/']
const NO_SIDEBAR_PATHS = ['/login', '/api', '/offerte/', '/werkafspraak/', '/klant', '/rapporten/', ...OPENBAAR]
const BARE_PATHS = ['/offerte/', '/werkafspraak/', '/klant', '/rapporten/', ...OPENBAAR] // volledig kaal — eigen layout

// Segment-bewust vergelijken: '/klant' is het klantportaal (/klant, /klant/...), maar NIET
// '/klanten'. Met een kale startsWith viel /klanten/<id> onder het klantportaal, kreeg de
// pagina geen <html>/<body>/zijbalk en crashte React bij router.refresh() (klant opslaan).
function opPad(pathname: string, p: string): boolean {
  if (p.endsWith('/')) return pathname.startsWith(p)
  return pathname === p || pathname.startsWith(p + '/')
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const headersList = await headers()
  const pathname = headersList.get('x-pathname') ?? headersList.get('x-invoke-path') ?? ''

  const isBare = BARE_PATHS.some(p => opPad(pathname, p))
  if (isBare) return <>{children}</>

  const showSidebar = !NO_SIDEBAR_PATHS.some(p => opPad(pathname, p))

  let nieuwCount = 0
  let notifCount = 0
  let rol: Rol = 'eigenaar'

  if (showSidebar) {
    try {
      const session = await requireSession()
      if (session) {
        rol = session.rol ?? 'eigenaar'
        const [r1, r2] = await Promise.all([
          sql`SELECT COUNT(*)::int AS n FROM klussen WHERE status = 'nieuw'`,
          sql`SELECT COUNT(*)::int AS n FROM admin_notifications WHERE gelezen = FALSE`,
        ])
        nieuwCount = r1[0]?.n ?? 0
        notifCount = r2[0]?.n ?? 0
      }
    } catch {}
  }

  return (
    <html lang="nl" className={`${inter.variable} ${outfit.variable} ${mono.variable}${pathname.startsWith('/login') ? '' : ' crm'}`} suppressHydrationWarning>
      <head>
        {/* Gekozen thema toepassen vóór het tekenen (geen witte flits in donkere modus) */}
        <script nonce={headersList.get('x-nonce') ?? undefined} dangerouslySetInnerHTML={{ __html: THEMA_SCRIPT }} />
      </head>
      <body>
        {showSidebar && <Sidebar nieuwCount={nieuwCount} notifCount={notifCount} rol={rol} />}
        <main className={showSidebar ? 'main-content' : ''}>
          {children}
        </main>
        {showSidebar && <MobileFab />}
      </body>
    </html>
  )
}
