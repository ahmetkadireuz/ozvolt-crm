export const dynamic = 'force-dynamic'
export const revalidate = 0

import type { Metadata } from 'next'
import Link from 'next/link'
import Icon from '@/components/Icon'
import { STANDAARD_OMSLAG, leesInstelling } from '@/lib/instellingen'
import OffertepaginaClient from './OffertepaginaClient'

export const metadata: Metadata = { title: 'Offertepagina' }

export default async function OffertepaginaInstellingen() {
  const foto = await leesInstelling<{ url: string; alt: string }>(STANDAARD_OMSLAG).catch(() => null)
  return (
    <div>
      <div className="topbar">
        <div>
          <Link href="/instellingen" className="doc-terug"><Icon name="arrow-left" size={14} /> Instellingen</Link>
          <h1 className="page-title">Offertepagina</h1>
          <p className="page-sub">Wat de klant ziet bij een thuisbatterij-offerte.</p>
        </div>
      </div>
      <OffertepaginaClient begin={foto?.url ? foto : null} />
    </div>
  )
}
