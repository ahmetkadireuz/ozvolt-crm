'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import StatusBadge from '@/components/StatusBadge'
import Icon from '@/components/Icon'
import { berekenTotalen, formatEuro } from '@/lib/utils'

function datumNL(dt: string) {
  const d = new Date(dt)
  return [
    String(d.getDate()).padStart(2, '0'),
    String(d.getMonth() + 1).padStart(2, '0'),
    d.getFullYear(),
  ].join('-')
}

/** Werk: type werk van het project, anders de eerste regel */
function werk(o: any): string {
  const eerste = Array.isArray(o.regels) ? o.regels[0]?.omschrijving : null
  return o.klus_type_werk || eerste || '—'
}

export default function OffertesTable({ offertes }: { offertes: any[] }) {
  const router = useRouter()
  const [zoek, setZoek] = useState('')
  const [busy, setBusy] = useState(false)

  const lijst = useMemo(() => {
    const q = zoek.toLowerCase().trim()
    if (!q) return offertes
    return offertes.filter((o: any) =>
      `${o.klant_naam} ${o.locatie ?? ''} ozvt-${String(o.offertenummer).padStart(4, '0')} ${o.offertenummer}`.toLowerCase().includes(q)
    )
  }, [offertes, zoek])

  async function verwijder(o: any) {
    if (!confirm(`Offerte OZVT-${String(o.offertenummer).padStart(4, '0')} van ${o.klant_naam} definitief verwijderen?`)) return
    setBusy(true)
    await fetch(`/api/offertes/${o.id}`, { method: 'DELETE' })
    setBusy(false)
    router.refresh()
  }

  return (
    <>
      <div className="list-search">
        <span className="ico"><Icon name="search" size={18} /></span>
        <input
          type="search"
          value={zoek}
          onChange={e => setZoek(e.target.value)}
          placeholder="Zoek op klant of offertenummer…"
        />
      </div>

      {lijst.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', color: 'var(--text-mute)', padding: '32px' }}>
          Geen offertes gevonden{zoek ? ` voor "${zoek}"` : ''}.
        </div>
      ) : (
        <>
          {/* Desktop tabel */}
          <div className="card desktop-only" style={{ padding: 0 }}>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Klant</th><th>Werk</th><th>Nummer</th><th>Datum</th>
                    <th style={{ textAlign: 'right' }}>Bedrag</th><th>Status</th><th style={{ width: 44 }}></th>
                  </tr>
                </thead>
                <tbody>
                  {lijst.map((o: any) => {
                    const totalen = berekenTotalen(o.regels ?? [], o.korting_pct, o.btw_pct)
                    const verlopen = o.geldig_tot && new Date(o.geldig_tot) < new Date() && !['geaccepteerd', 'geweigerd', 'vervangen'].includes(o.status)
                    return (
                      <tr key={o.id} style={{ cursor: 'pointer' }} onClick={() => router.push(`/offertes/${o.id}`)}>
                        <td>
                          <div style={{ fontWeight: 700, color: 'var(--navy)' }}>{o.klant_naam}</div>
                          {o.locatie && <div style={{ fontSize: '.75rem', color: 'var(--text-soft)', marginTop: 1 }}>{o.locatie}</div>}
                        </td>
                        <td style={{ color: 'var(--text-2)', maxWidth: 260 }}>{werk(o)}</td>
                        <td className="mono" style={{ color: 'var(--text-soft)', fontSize: '.78rem' }}>OZVT-{String(o.offertenummer).padStart(4, '0')}</td>
                        <td className="mono" style={{ color: 'var(--text-mute)', fontSize: '.78rem' }}>
                          {datumNL(o.datum)}
                          {verlopen && <div style={{ color: 'var(--red)', fontSize: '.7rem', fontWeight: 700 }}>verlopen</div>}
                        </td>
                        <td className="mono" style={{ fontWeight: 700, color: 'var(--navy)', textAlign: 'right' }}>{formatEuro(totalen.inclBtw)}</td>
                        <td>
                          <StatusBadge status={o.status} />
                          {o.aangemaakt_door === 'bot' && <span className="badge badge-bot" style={{ marginLeft: 6 }} title="Concept aangemaakt door de offertebot">door bot</span>}
                        </td>
                        <td onClick={e => e.stopPropagation()}>
                          <div className="row-actions">
                            <button className="btn-row-del" title="Verwijderen" disabled={busy} onClick={() => verwijder(o)}>
                              <Icon name="trash" size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobiel: kaartjes */}
          <div className="klus-cards mobile-only">
            {lijst.map((o: any) => {
              const totalen = berekenTotalen(o.regels ?? [], o.korting_pct, o.btw_pct)
              return (
                <div key={o.id} className="klus-card" onClick={() => router.push(`/offertes/${o.id}`)}>
                  <div className="klus-card-top">
                    <div style={{ minWidth: 0 }}>
                      <div className="klus-card-naam">{o.klant_naam}</div>
                      <div className="klus-card-meta">{werk(o) !== '—' ? `${werk(o)} · ` : ''}OZVT-{String(o.offertenummer).padStart(4, '0')} · {datumNL(o.datum)}</div>
                    </div>
                    <div className="klus-card-side">
                      <StatusBadge status={o.status} />
                      {o.aangemaakt_door === 'bot' && <span className="badge badge-bot" title="Concept aangemaakt door de offertebot">door bot</span>}
                      <span className="klus-card-bedrag">{formatEuro(totalen.inclBtw)}</span>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}
    </>
  )
}
