export const dynamic = 'force-dynamic'
export const revalidate = 0

import type { Metadata } from 'next'
import Link from 'next/link'
import { sql } from '@/lib/db'
import FacturenTable from './FacturenTable'
import Icon from '@/components/Icon'
import { formatEuro } from '@/lib/utils'
import { factuurCijfers } from '@/lib/factuur-cijfers'
import { hoogsteFactuurnummers, verwijderenGeblokkeerd } from '@/lib/facturen'

export const metadata: Metadata = { title: 'Facturen' }

const STATUS_TABS = [
  { key: 'alles', label: 'Alles' },
  { key: 'concept', label: 'Concept' },
  { key: 'verstuurd', label: 'Verstuurd' },
  { key: 'te_laat', label: 'Te laat' },
  { key: 'betaald', label: 'Betaald' },
]

export default async function FacturenPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = 'alles' } = await searchParams
  const validStatuses = ['concept','verstuurd','betaald','te_laat']
  const filter = validStatuses.includes(status) ? status : null

  const facturen = filter
    ? await sql`SELECT f.*, kt.naam AS klant_naam, ks.type_werk AS klus_type_werk FROM facturen f JOIN klanten kt ON kt.id = f.klant_id LEFT JOIN klussen ks ON ks.id = f.klus_id WHERE f.status = ${filter} ORDER BY f.factuurdatum DESC, f.id DESC`
    : await sql`SELECT f.*, kt.naam AS klant_naam, ks.type_werk AS klus_type_werk FROM facturen f JOIN klanten kt ON kt.id = f.klant_id LEFT JOIN klussen ks ON ks.id = f.klus_id ORDER BY f.factuurdatum DESC, f.id DESC`

  const counts = await sql`SELECT status, COUNT(*)::int AS n FROM facturen GROUP BY status`
  const cm: Record<string, number> = { alles: 0 }
  counts.forEach((r: any) => { cm[r.status] = r.n; cm['alles'] = (cm['alles'] || 0) + r.n })

  // Tegels: altijd over alle facturen, los van het filter. Zelfde definitie als Cijfers en
  // Boekhouding (lib/factuur-cijfers.ts): demo-facturen tellen niet mee.
  const [fc, hoogste] = await Promise.all([factuurCijfers(), hoogsteFactuurnummers()])
  const tegels = [
    { label: `Openstaand (${fc.open.aantal})`, waarde: formatEuro(fc.open.bedrag), href: '/facturen?status=verstuurd', rood: false },
    { label: `Te laat (${fc.teLaat.aantal})`, waarde: formatEuro(fc.teLaat.bedrag), href: '/facturen?status=te_laat', rood: fc.teLaat.aantal > 0 },
    { label: `Betaald (facturen ${fc.jaar})`, waarde: formatEuro(fc.betaaldJaar), href: '/facturen?status=betaald', rood: false },
    { label: 'Concepten', waarde: String(fc.concept), href: '/facturen?status=concept', rood: false },
  ]

  return (
    <div>
      <div className="topbar">
        <div>
          <h1 className="page-title">Facturen</h1>
          <p className="page-sub">{cm['alles'] ?? 0} {cm['alles'] === 1 ? 'factuur' : 'facturen'} totaal</p>
        </div>
        <Link href="/facturen/nieuw" className="btn btn-primary">
          <Icon name="plus" size={16} />
          Nieuwe factuur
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
            <Link key={tab.key} href={`/facturen?status=${tab.key}`} className={`filter-tab ${status === tab.key ? 'active' : ''}`}>
              {tab.label} ({cm[tab.key] ?? 0})
            </Link>
          ))}
        </div>
      </div>

      <FacturenTable facturen={JSON.parse(JSON.stringify(
        // Verwijderknop alleen bij een nooit verstuurd concept met het laatste nummer (server dwingt het ook af)
        (facturen as any[]).map(f => ({ ...f, verwijderbaar: !verwijderenGeblokkeerd(f, hoogste) }))
      ))} />
    </div>
  )
}
