import type { Metadata } from 'next'
import Link from 'next/link'
import Icon, { type IconName } from '@/components/Icon'
import { vereisEigenaarPagina } from '@/lib/autorisatie'

export const metadata: Metadata = { title: 'Instellingen' }

const ONDERDELEN: { href: string; titel: string; uitleg: string; icoon: IconName }[] = [
  { href: '/instellingen/boekhouding', titel: 'Koppelingen & betalen', uitleg: 'Moneybird, Rabo Smart Pay, Tikkie en demo-klant.', icoon: 'book' },
  { href: '/instellingen/offertepagina', titel: 'Offertepagina', uitleg: 'Standaard omslagfoto voor thuisbatterij-offertes.', icoon: 'file-text' },
  { href: '/instellingen/bestanden', titel: 'Bestanden', uitleg: 'Foto’s en documenten privé: bestaande bestanden overzetten.', icoon: 'lock' },
  { href: '/instellingen/gebruikers', titel: 'Gebruikers', uitleg: 'Accounts toevoegen (bijv. meekijk voor de boekhouder), deactiveren, nieuw startwachtwoord.', icoon: 'users' },
  { href: '/instellingen/beveiliging', titel: 'Beveiliging', uitleg: 'Laatste logins en mislukte inlogpogingen.', icoon: 'lock' },
  { href: '/wachtwoord', titel: 'Wachtwoord wijzigen', uitleg: 'Je eigen wachtwoord aanpassen.', icoon: 'lock' },
  { href: '/notificaties', titel: 'Meldingen', uitleg: 'Alle meldingen en pushmeldingen op je telefoon.', icoon: 'bell' },
  { href: '/whatsapp', titel: 'WhatsApp', uitleg: 'Berichten en gesprekken met klanten.', icoon: 'whatsapp' },
  { href: '/mail', titel: 'Mail AI', uitleg: 'Mails laten opstellen en beantwoorden.', icoon: 'sparkles' },
  { href: '/afspraken', titel: 'Werkafspraken', uitleg: 'Afspraken die klanten digitaal bevestigen.', icoon: 'check-circle' },
]

export default async function InstellingenPage() {
  await vereisEigenaarPagina()
  return (
    <div>
      <div className="topbar">
        <div>
          <h1 className="page-title">Instellingen</h1>
          <p className="page-sub">Koppelingen en communicatie. Licht/donker wissel je onderaan het menu.</p>
        </div>
      </div>

      <div className="hub-grid">
        {ONDERDELEN.map(o => (
          <Link key={o.href} href={o.href} className="hub-kaart">
            <span className="hub-ico"><Icon name={o.icoon} size={20} /></span>
            <span>
              <span className="hub-titel" style={{ display: 'block' }}>{o.titel}</span>
              <span className="hub-uitleg" style={{ display: 'block' }}>{o.uitleg}</span>
            </span>
          </Link>
        ))}
      </div>

    </div>
  )
}
