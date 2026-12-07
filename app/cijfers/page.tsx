export const dynamic = 'force-dynamic'
export const revalidate = 0

import type { Metadata } from 'next'
import Link from 'next/link'
import { formatEuro } from '@/lib/db'
import { getDashboardData } from '@/lib/dashboard-cache'
import StatusBadge from '@/components/StatusBadge'
import Icon from '@/components/Icon'
import SubTabs, { CIJFERS_TABS } from '@/components/SubTabs'

export const metadata: Metadata = { title: 'Boekhouding & cijfers' }

// De geld-tegels en -lijsten die vroeger op het dashboard stonden. Het startscherm (Vandaag)
// toont bewust geen bedragen meer; hier staan ze bij elkaar.

function totaalFactuur(f: any) {
  const sub = f.regels.reduce((acc: number, r: any) => acc + Number(r.aantal) * Number(r.prijs), 0)
  return sub * (1 + f.btw_pct / 100)
}
function totaalOfferte(o: any) {
  const sub = o.regels.reduce((acc: number, r: any) => acc + Number(r.aantal) * Number(r.prijs), 0)
  // korting_pct bevat een bedrag in euro's (zie RegelEditor), geen percentage
  return Math.max(0, sub - Number(o.korting_pct ?? 0)) * (1 + o.btw_pct / 100)
}

export default async function CijfersPage() {
  const { stats, geldStats, openFacturen, recenteOffertes } = await getDashboardData()
  const s = stats[0]
  const g = geldStats[0]

  const omzetTrend = Number(g.omzet_vorige_maand) > 0
    ? Math.round(((Number(g.omzet_maand) - Number(g.omzet_vorige_maand)) / Number(g.omzet_vorige_maand)) * 100)
    : null
  const maandNaam = new Date().toLocaleDateString('nl-NL', { month: 'long', timeZone: 'Europe/Amsterdam' })

  return (
    <div>
      <SubTabs tabs={CIJFERS_TABS} label="Boekhouding & cijfers" />
      <div className="topbar">
        <div>
          <h1 className="page-title">Boekhouding &amp; cijfers</h1>
          <p className="page-sub">Omzet, openstaande offertes en facturen. Demo-gegevens tellen niet mee.</p>
        </div>
      </div>

      <div className="stat-grid">
        <Link href="/facturen?status=betaald" className="stat-link">
          <div className="stat-card">
            <div className="stat-label"><span className="stat-dot green" /> Omzet {maandNaam}</div>
            <div className="stat-value">{formatEuro(Number(g.omzet_maand))}</div>
            {omzetTrend !== null
              ? <div className="stat-sub" style={{ color: omzetTrend >= 0 ? 'var(--green)' : 'var(--red)' }}>
                  {omzetTrend >= 0 ? '↑' : '↓'} {Math.abs(omzetTrend)}% vs vorige maand
                </div>
              : <div className="stat-sub">Betaalde facturen</div>}
          </div>
        </Link>

        <Link href="/offertes" className="stat-link">
          <div className="stat-card">
            <div className="stat-label"><span className="stat-dot purple" /> Open offertes</div>
            <div className="stat-value">{formatEuro(Number(g.offertes_waarde))}</div>
            <div className="stat-sub">{s.offertes_open} offerte{s.offertes_open !== 1 ? 's' : ''} uitstaand</div>
          </div>
        </Link>

        <Link href="/facturen" className="stat-link">
          <div className="stat-card">
            <div className="stat-label"><span className="stat-dot orange" /> Open facturen</div>
            <div className="stat-value">{formatEuro(Number(g.facturen_open_waarde))}</div>
            <div className="stat-sub">{s.facturen_open} {s.facturen_open === 1 ? 'factuur' : 'facturen'} open</div>
          </div>
        </Link>

        <Link href="/facturen?status=te_laat" className="stat-link">
          <div className="stat-card">
            <div className="stat-label"><span className={`stat-dot ${s.te_laat > 0 ? 'red' : 'green'}`} /> Te laat</div>
            <div className="stat-value" style={{ color: s.te_laat > 0 ? 'var(--red)' : 'var(--text-soft)' }}>
              {s.te_laat > 0 ? formatEuro(Number(g.te_laat_waarde)) : '—'}
            </div>
            <div className="stat-sub" style={{ color: s.te_laat > 0 ? 'var(--red)' : 'var(--text-mute)' }}>
              {s.te_laat > 0 ? `${s.te_laat} ${s.te_laat === 1 ? 'factuur' : 'facturen'} verlopen` : 'Alles op tijd'}
            </div>
          </div>
        </Link>
      </div>

      <div className="detail-grid">
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div className="section-label" style={{ margin: 0 }}>
              <Icon name="receipt" size={14} /> Openstaande facturen
            </div>
            <Link href="/facturen" className="btn-link" style={{ fontSize: '.76rem' }}>Alle facturen →</Link>
          </div>
          {openFacturen.length === 0 ? (
            <p className="text-muted" style={{ fontSize: '.84rem', margin: 0 }}>Geen openstaande facturen.</p>
          ) : openFacturen.map((f: any) => (
            <Link key={f.id} href={`/facturen/${f.id}`} style={{ display: 'block', textDecoration: 'none', padding: '10px 0', borderBottom: '1px solid var(--line-soft)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: '.88rem', color: 'var(--navy)' }}>{f.klant_naam}</div>
                  <div style={{ fontSize: '.76rem', color: 'var(--text-mute)' }}>{f.factuurnummer} · {new Date(f.factuurdatum).toLocaleDateString('nl-NL')}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: 700, fontSize: '.9rem', color: f.status === 'te_laat' ? 'var(--red)' : 'var(--navy)' }}>
                    {formatEuro(totaalFactuur(f))}
                  </div>
                  <StatusBadge status={f.status} />
                </div>
              </div>
            </Link>
          ))}
        </div>

        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div className="section-label" style={{ margin: 0 }}>
              <Icon name="file-text" size={14} /> Open offertes
            </div>
            <Link href="/offertes" className="btn-link" style={{ fontSize: '.76rem' }}>Alle offertes →</Link>
          </div>
          {recenteOffertes.length === 0 ? (
            <p className="text-muted" style={{ fontSize: '.84rem', margin: 0 }}>Geen open offertes.</p>
          ) : recenteOffertes.map((o: any) => (
            <Link key={o.id} href={`/offertes/${o.id}`} style={{ display: 'block', textDecoration: 'none', padding: '10px 0', borderBottom: '1px solid var(--line-soft)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: '.88rem', color: 'var(--navy)' }}>{o.klant_naam}</div>
                  <div style={{ fontSize: '.76rem', color: 'var(--text-mute)' }}>OZVT-{String(o.offertenummer).padStart(4, '0')} · {new Date(o.datum).toLocaleDateString('nl-NL')}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: 700, fontSize: '.9rem', color: 'var(--navy)' }}>{formatEuro(totaalOfferte(o))}</div>
                  <StatusBadge status={o.status} />
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  )
}
