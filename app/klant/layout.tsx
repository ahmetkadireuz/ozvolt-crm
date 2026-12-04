import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import Link from 'next/link'
import BedrijfFooter from '@/components/BedrijfFooter'
import '../globals.css'
import './klant.css'

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  display: 'swap',
  variable: '--font-inter',
})

export const metadata: Metadata = {
  title: { default: 'Mijn Ozvolt Portaal', template: '%s — Ozvolt' },
  themeColor: '#15233b',
}

export default function KlantLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="nl" className={inter.variable}>
      <body className="kp-body">
        <header className="kp-header">
          <Link href="/klant/dashboard" className="kp-brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-wit.png?v=3" alt="Ozvolt Elektrotechniek" />
            <span className="kp-brand-tag">Klantportaal</span>
          </Link>
          <a href="mailto:info@ozvoltelektro.nl" className="kp-header-link">
            Contact<span className="lang"> · info@ozvoltelektro.nl</span>
          </a>
        </header>
        <main className="kp-main">{children}</main>
        <BedrijfFooter style={{ maxWidth: 860, margin: '0 auto', padding: '24px 20px 32px' }} />
      </body>
    </html>
  )
}
