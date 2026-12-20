export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import Icon from '@/components/Icon'
import { requireSession, heeftRol } from '@/lib/session'
import BestandenClient from './BestandenClient'

export const metadata: Metadata = { title: 'Bestanden' }

export default async function BestandenInstellingen() {
  const s = await requireSession()
  if (!s || !heeftRol(s, 'eigenaar')) redirect('/')
  return (
    <div>
      <div className="topbar">
        <div>
          <Link href="/instellingen" className="doc-terug"><Icon name="arrow-left" size={14} /> Instellingen</Link>
          <h1 className="page-title">Bestanden</h1>
          <p className="page-sub">Foto&apos;s en documenten privé opslaan in plaats van via een openbare link.</p>
        </div>
      </div>
      <BestandenClient />
    </div>
  )
}
