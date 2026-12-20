export const dynamic = 'force-dynamic'
export const revalidate = 0

import type { Metadata } from 'next'
import Link from 'next/link'
import { sql } from '@/lib/db'
import OffertesTable from './OffertesTable'
import Icon from '@/components/Icon'
import { berekenTotalen, formatEuro } from '@/lib/utils'

export const metadata: Metadata = { title: 'Offertes' }

const STATUS_TABS = [
  { key: 'alles', label: 'Alles' },
  { key: 'concept', label: 'Concept' },
  { key: 'gestuurd', label: 'Gestuurd' },
  { key: 'geaccepteerd', label: 'Geaccepteerd' },
  { key: 'verlopen', label: 'Verlopen' },
  { key: 'geweigerd', label: 'Geweigerd' },
  { key: 'vervangen', label: 'Vervangen' },
]

export default async function OffertesPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = 'alles' } = await searchParams
  const validStatuses = ['concept','gestuurd','geaccepteerd','verlopen','geweigerd','vervangen']
  const filter = validStatuses.includes(status) ? status : null

  const offertes = filter
    ? await sql`SELECT o.*, kt.naam AS klant_naam, kt.locatie, ks.type_werk AS klus_type_werk FROM offertes o JOIN klanten kt ON kt.id = o.klant_id LEFT JOIN klussen ks ON ks.id = o.klus_id WHERE o.status = ${filter} ORDER BY o.datum DESC, o.id DESC`
    : await sql`SELECT o.*, kt.naam AS klant_naam, kt.locatie, ks.type_werk AS klus_type_werk FROM offertes o JOIN klanten kt ON kt.id = o.klant_id LEFT JOIN klussen ks ON ks.id = o.klus_id ORDER BY o.datum DESC, o.id DESC`

  const counts = await sql`SELECT status, COUNT(*)::int AS n FROM offertes GROUP BY status`
  const cm: Record<string, number> = { alles: 0 }
  counts.forEach((r: any) => { cm[r.status] = r.n; cm['alles'] = (cm['alles'] || 0) + r.n })

  // Tegels: altijd over alle offertes, los van het filter
  const alle = await sql`SELECT status, regels, korting_pct, btw_pct, geldig_tot, accepted_at, datum FROM offertes WHERE status <> 'vervangen'`
  const nu = new Date()
  const over7 = new Date(nu.getTime() + 7 * 864e5)
  const jaarStart = new Date(nu.getFullYear(), 0, 1)
  let wacht = 0, wachtN = 0, akkoordJaar = 0, akkoordN = 0, verlooptN = 0, conceptN = 0
  for (const o of alle as any[]) {
    const bedrag = berekenTotalen(Array.isArray(o.regels) ? o.regels : [], Number(o.korting_pct ?? 0), Number(o.btw_pct ?? 21)).inclBtw
    if (o.status === 'concept') conceptN++
    if (o.status === 'gestuurd') {
      wacht += bedrag; wachtN++
      if (o.geldig_tot && new Date(o.geldig_tot) <= over7) verlooptN++
    }
    // Akkoord = getekend (accepted_at) óf handmatig op geaccepteerd gezet (dan geen accepted_at: telt op offertedatum).
    // Eerder telden alleen offertes met accepted_at, waardoor handmatig geaccepteerde offertes ontbraken.
    const akkoordOp = o.accepted_at ?? (o.status === 'geaccepteerd' ? o.datum : null)
    if ((o.status === 'geaccepteerd' || o.accepted_at) && akkoordOp && new Date(akkoordOp) >= jaarStart) { akkoordJaar += bedrag; akkoordN++ }
  }
  const tegels = [
    { label: `Wacht op akkoord (${wachtN})`, waarde: formatEuro(wacht), href: '/offertes?status=gestuurd', rood: false },
    { label: 'Verloopt binnen 7 dagen', waarde: String(verlooptN), href: '/offertes?status=gestuurd', rood: verlooptN > 0 },
    { label: `Akkoord dit jaar (${akkoordN})`, waarde: formatEuro(akkoordJaar), href: '/offertes?status=geaccepteerd', rood: false },
    { label: 'Concepten', waarde: String(conceptN), href: '/offertes?status=concept', rood: false },
  ]

  return (
    <div>
      <div className="topbar">
        <div>
          <h1 className="page-title">Offertes</h1>
          <p className="page-sub">{cm['alles'] ?? 0} offerte{cm['alles'] === 1 ? '' : 's'} totaal</p>
        </div>
        <Link href="/offertes/nieuw" className="btn btn-primary">
          <Icon name="plus" size={16} />
          Nieuwe offerte
        </Link>
      </div>

      <section aria-label="Kort overzicht" className="vd-tegels lijst-tegels">
        {tegels.map(t => (
          <Link key={t.label} href={t.href} className={`vd-tegel${t.rood ? ' tegel-rood' : ''}`}>
            <span className="vd-tegel-label">{t.label}</span>
            <span className="vd-tegel-waarde">{t.waarde}</span>
          </Link>
        ))}
      </section>

      <div className="toolbar">
        <div className="filter-tabs">
          {STATUS_TABS.map(tab => (
            <Link key={tab.key} href={`/offertes?status=${tab.key}`} className={`filter-tab ${status === tab.key ? 'active' : ''}`}>
              {tab.label} ({cm[tab.key] ?? 0})
            </Link>
          ))}
        </div>
      </div>

      <OffertesTable offertes={JSON.parse(JSON.stringify(offertes))} />
    </div>
  )
}
