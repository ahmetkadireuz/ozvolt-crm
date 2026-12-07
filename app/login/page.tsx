export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getSession } from '@/lib/session'
import Icon from '@/components/Icon'
import Logo, { Bars } from '@/components/Logo'
import BedrijfFooter from '@/components/BedrijfFooter'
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
      {/* Linker paneel — alleen het logo (bewust geen tekst over het systeem) */}
      <aside className="lg-merk">
        <Bars variant="neg" thickness={34} gap={26} className="lg-deco" />

        <div className="lg-merk-logo">
          <Logo size={56} variant="neg" />
        </div>
      </aside>

      {/* Rechter paneel — inlogformulier */}
      <main className="lg-form-paneel">
        <div className="lg-form-wrap">
          <div className="lg-mobiel-logo"><Logo size={36} variant="pos" /></div>

          <h1 className="lg-welkom">Inloggen</h1>

          {error && (
            <div className="lg-fout" role="alert">
              <Icon name="alert-circle" size={18} />
              {error === 'locked'
                ? 'Te veel pogingen. Probeer het over 5 minuten opnieuw.'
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
        <BedrijfFooter style={{ paddingTop: 28 }} />
      </main>
    </div>
  )
}
