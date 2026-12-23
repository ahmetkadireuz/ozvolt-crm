export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { requireSession } from '@/lib/session'
import WachtwoordClient from './WachtwoordClient'

export const metadata: Metadata = { title: 'Wachtwoord wijzigen' }

export default async function WachtwoordPage() {
  const s = await requireSession()
  if (!s) redirect('/login')
  return (
    <div>
      <div className="topbar">
        <div>
          <h1 className="page-title">Wachtwoord wijzigen</h1>
          <p className="page-sub">
            {s.wijzigen
              ? 'Je bent ingelogd met een startwachtwoord. Kies eerst een eigen wachtwoord.'
              : `Ingelogd als ${s.naam || s.user}.`}
          </p>
        </div>
      </div>
      <div style={{ maxWidth: 480 }}>
        {s.gebruiker_id
          ? <WachtwoordClient verplicht={!!s.wijzigen} />
          : <div className="alert alert-warn">Deze sessie is van vóór de gebruikersaccounts. Log uit en opnieuw in; daarna kun je hier je wachtwoord wijzigen.</div>}
      </div>
    </div>
  )
}
