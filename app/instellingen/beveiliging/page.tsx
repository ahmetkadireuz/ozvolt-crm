export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import Link from 'next/link'
import Icon from '@/components/Icon'
import { vereisEigenaarPagina } from '@/lib/autorisatie'
import { laatsteLogins, beschrijfApparaat } from '@/lib/login-beveiliging'

export const metadata: Metadata = { title: 'Beveiliging' }

const REDENEN: Record<string, string> = {
  'ok': 'Ingelogd',
  'ok-gemigreerd': 'Ingelogd (account aangemaakt vanuit de oude login)',
  'ok-noodsleutel': 'Ingelogd met de noodsleutel',
  'fout-wachtwoord': 'Fout wachtwoord',
  'onbekende-gebruiker': 'Onbekende gebruikersnaam',
  'inactief': 'Account gedeactiveerd',
  'ongeldige-invoer': 'Ongeldige invoer',
  'geblokkeerd-ip': 'Geblokkeerd (te veel pogingen vanaf dit IP)',
  'geblokkeerd-gebruiker': 'Geblokkeerd (te veel pogingen op deze gebruikersnaam)',
}

export default async function BeveiligingPage() {
  await vereisEigenaarPagina()
  const regels = await laatsteLogins(100)
  return (
    <div>
      <div className="topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Link href="/instellingen" className="btn btn-ghost btn-sm"><Icon name="arrow-left" size={16} /></Link>
          <div>
            <h1 className="page-title">Beveiliging</h1>
            <p className="page-sub">De laatste 100 logins en mislukte inlogpogingen. Een onbekende login? Geef die gebruiker een nieuw startwachtwoord onder Gebruikers.</p>
          </div>
        </div>
      </div>
      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr><th>Tijdstip</th><th>Gebruiker</th><th>Resultaat</th><th>Apparaat</th><th>IP</th></tr>
            </thead>
            <tbody>
              {regels.length === 0 && <tr><td colSpan={5}>Nog geen logins vastgelegd.</td></tr>}
              {regels.map(r => (
                <tr key={r.id} style={{ cursor: 'default' }}>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {new Date(r.tijdstip).toLocaleString('nl-NL', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Europe/Amsterdam' })}
                  </td>
                  <td>{r.gebruikersnaam || '—'}</td>
                  <td>
                    <span className={`badge ${r.gelukt ? 'badge-geaccepteerd' : 'badge-verlopen'}`}>
                      {REDENEN[r.reden] ?? r.reden ?? (r.gelukt ? 'Ingelogd' : 'Mislukt')}
                    </span>
                  </td>
                  <td title={r.user_agent ?? ''}>
                    {beschrijfApparaat(r.user_agent ?? '')}
                    {r.apparaat_id && <div style={{ fontSize: '.7rem', color: 'var(--text-mute)', fontFamily: 'var(--font-mono)' }}>#{String(r.apparaat_id).slice(0, 6)}</div>}
                  </td>
                  <td style={{ fontFamily: 'var(--font-mono)', fontSize: '.78rem' }}>{r.ip}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
