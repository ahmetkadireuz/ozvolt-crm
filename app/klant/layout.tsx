import type { Metadata } from 'next'
import { Outfit } from 'next/font/google'
import Link from 'next/link'
import OzvoltLogo from '@/components/OzvoltLogo'
import { BEDRIJF_INFO, OPENBARE_PAGINAS, bedrijfAdres, bedrijfTelefoon, telefoonLink } from '@/lib/bedrijf'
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
  robots: { index: false, follow: false },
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
              <div className="kp-footer-naam">{BEDRIJF_INFO.naam}</div>
              {bedrijfAdres() && <div>{bedrijfAdres()}</div>}
              <div>KvK {BEDRIJF_INFO.kvk} · Btw {BEDRIJF_INFO.btw}</div>
            </div>
            <div className="kp-footer-r">
              <a href={telefoonLink()}>{bedrijfTelefoon()}</a>
              <a href={`mailto:${BEDRIJF_INFO.email}`}>{BEDRIJF_INFO.email}</a>
              <a href="https://www.ozvoltelektro.nl" target="_blank" rel="noopener noreferrer">ozvoltelektro.nl</a>
            </div>
            <nav className="kp-footer-links" aria-label="Juridische informatie">
              {OPENBARE_PAGINAS.map(p => <a key={p.href} href={p.href}>{p.label}</a>)}
            </nav>
          </div>
        </footer>
      </body>
    </html>
  )
}
