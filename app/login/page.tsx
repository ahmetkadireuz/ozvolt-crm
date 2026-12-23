export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getSession } from '@/lib/session'
import Icon from '@/components/Icon'
import { BEDRIJF_INFO, OPENBARE_PAGINAS } from '@/lib/bedrijf'
import './login.css'

export const metadata: Metadata = {
  title: { absolute: 'Inloggen — Ozvolt Elektrotechniek' },
  description: 'Ozvolt Elektrotechniek',
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
}

// Huisstijl 2026 (zie ozvolt-website/CLAUDE.md): navy #1C2A44, staalblauw #5B7A99,
// accent #3E8EDE, Outfit + JetBrains Mono. De inlogpagina is altijd licht, ook in donkere modus.

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  const session = await getSession()
  if (session?.loggedIn) redirect('/')

  const { error } = await searchParams

  return (
    <div className="lg">
      <main className="lg-midden">
        <div className="lg-kaart">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo-transparant.png"
            alt="Ozvolt Elektrotechniek"
            width={1108}
            height={291}
            className="lg-logo"
          />

          <h1 className="lg-titel">Inloggen</h1>

          {error && (
            <div className="lg-fout" role="alert">
              <Icon name="alert-circle" size={18} />
              {error === 'locked'
                ? 'Te veel mislukte pogingen. Probeer het over 15 minuten opnieuw.'
                : 'Onjuiste gebruikersnaam of wachtwoord.'}
            </div>
          )}

          <form action="/api/auth/login" method="POST" className="lg-form">
            <label className="lg-veld">
              <span>Gebruikersnaam</span>
              <span className="lg-invoer">
                <Icon name="user" size={18} />
                <input type="text" name="username" autoComplete="username" required autoFocus />
              </span>
            </label>

            <label className="lg-veld">
              <span>Wachtwoord</span>
              <span className="lg-invoer">
                <Icon name="lock" size={18} />
                <input type="password" name="password" autoComplete="current-password" required />
              </span>
            </label>

            <button type="submit" className="lg-knop">
              Inloggen
              <Icon name="login" size={18} />
            </button>
          </form>

          <p className="lg-hulp">
            Problemen met inloggen? Mail{' '}
            <a href="mailto:info@ozvoltelektro.nl">info@ozvoltelektro.nl</a>
          </p>
        </div>
      </main>

      {/* Kale linkregel; de volledige bedrijfsgegevens staan op de gelinkte pagina's */}
      <footer className="lg-voet">
        <span>{BEDRIJF_INFO.naam}</span>
        <nav aria-label="Juridische informatie">
          {OPENBARE_PAGINAS.map(p => (
            <a key={p.href} href={p.href}>{p.label}</a>
          ))}
        </nav>
      </footer>
    </div>
  )
}
