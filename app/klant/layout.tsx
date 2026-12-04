import type { Metadata } from 'next'
import { Outfit } from 'next/font/google'
import Link from 'next/link'
import OzvoltLogo from '@/components/OzvoltLogo'
import '../globals.css'
import './klant.css'

// Klantportaal in de huisstijl van ozvoltelektro.nl: Outfit, witte kop, navy met blauw accent.
const outfit = Outfit({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-outfit',
})

export const metadata: Metadata = {
  title: { default: 'Mijn Ozvolt Portaal', template: '%s — Ozvolt' },
  themeColor: '#FFFFFF',
}

export default function KlantLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="nl" className={outfit.variable}>
      <body className="kp-body">
        <header className="kp-header">
          <div className="kp-header-in">
            <Link href="/klant/dashboard" className="kp-brand" aria-label="Naar het overzicht">
              <OzvoltLogo size={30} />
              <span className="kp-brand-tag">Klantportaal</span>
            </Link>
            <a href="mailto:info@ozvoltelektro.nl" className="kp-header-link">
              Contact<span className="lang"> · info@ozvoltelektro.nl</span>
            </a>
          </div>
        </header>
        <main className="kp-main">{children}</main>
        <footer className="kp-footer">
          <div className="kp-footer-in">
            <div>
              <div className="kp-footer-naam">Ozvolt Elektrotechniek</div>
              <div>KvK 99837366 · Btw NL005413208B33</div>
            </div>
            <div className="kp-footer-r">
              <a href="tel:0644998789">06 44 99 87 89</a>
              <a href="mailto:info@ozvoltelektro.nl">info@ozvoltelektro.nl</a>
              <a href="https://www.ozvoltelektro.nl" target="_blank" rel="noreferrer">ozvoltelektro.nl</a>
            </div>
          </div>
        </footer>
      </body>
    </html>
  )
}
