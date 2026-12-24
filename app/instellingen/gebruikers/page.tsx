export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import Link from 'next/link'
import Icon from '@/components/Icon'
import { vereisEigenaarPagina } from '@/lib/autorisatie'
import { alleGebruikers } from '@/lib/gebruikers'
import GebruikersClient from './GebruikersClient'

export const metadata: Metadata = { title: 'Gebruikers' }

export default async function GebruikersPage() {
  const s = await vereisEigenaarPagina()
  const gebruikers = await alleGebruikers()
  return (
    <div>
      <div className="topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Link href="/instellingen" className="btn btn-ghost btn-sm"><Icon name="arrow-left" size={16} /></Link>
          <div>
            <h1 className="page-title">Gebruikers</h1>
            <p className="page-sub">Wie mag inloggen op het CRM. Meekijk = alleen lezen (bijvoorbeeld voor de boekhouder).</p>
          </div>
        </div>
      </div>
      <GebruikersClient begin={gebruikers} mijnId={s.gebruiker_id ?? null} />
    </div>
  )
}
