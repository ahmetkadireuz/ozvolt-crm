'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import StatusBadge from '@/components/StatusBadge'
import Icon from '@/components/Icon'
import { berekenTotalen, formatEuro } from '@/lib/utils'

function datumNL(dt: string | Date) {
  const d = new Date(dt)
  return [
    String(d.getDate()).padStart(2, '0'),
    String(d.getMonth() + 1).padStart(2, '0'),
    d.getFullYear(),
  ].join('-')
}

export default function FacturenTable({ facturen }: { facturen: any[] }) {
  const router = useRouter()
  const [zoek, setZoek] = useState('')
  const [busy, setBusy] = useState(false)

  const lijst = useMemo(() => {
    const q = zoek.toLowerCase().trim()
    if (!q) return facturen
    return facturen.filter((f: any) =>
      `${f.klant_naam} ${f.factuurnummer ?? ''}`.toLowerCase().includes(q)
    )
  }, [facturen, zoek])

  // Alleen een concept zonder nummer mag weg; een definitieve factuur crediteer je of zet je op vervallen
  const magWeg = (f: any) => f.status === 'concept' && !f.factuurnummer && !f.moneybird_id && !f.tikkie_token

  async function verwijder(f: any) {
    if (!confirm(`Concept van ${f.klant_naam} verwijderen?`)) return
    setBusy(true)
    const res = await fetch(`/api/facturen/${f.id}`, { method: 'DELETE' })
    const data = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) alert(data?.error ?? 'Verwijderen mislukt')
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
          placeholder="Zoek op klant of factuurnummer…"
        />
      </div>

      {lijst.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', color: 'var(--text-mute)', padding: '32px' }}>
          Geen facturen gevonden{zoek ? ` voor "${zoek}"` : ''}.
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
                    <th>Vervalt</th><th style={{ textAlign: 'right' }}>Bedrag</th><th>Status</th>
                    <th style={{ width: 44 }}></th>
                  </tr>
                </thead>
                <tbody>
                  {lijst.map((f: any) => {
                    const totalen = berekenTotalen(f.regels ?? [], 0, f.btw_pct)
                    const vervalDatum = new Date(f.factuurdatum)
                    vervalDatum.setDate(vervalDatum.getDate() + (f.betalingstermijn ?? 14))
                    const teLaat = f.status === 'verstuurd' && f.soort !== 'credit' && vervalDatum < new Date()
                    return (
                      <tr key={f.id} style={{ cursor: 'pointer' }} onClick={() => router.push(`/facturen/${f.id}`)}>
                        <td style={{ fontWeight: 700, color: 'var(--navy)' }}>{f.klant_naam}</td>
                        <td style={{ color: 'var(--text-2)', maxWidth: 240 }}>
                          {f.klus_type_werk || (Array.isArray(f.regels) && f.regels[0]?.omschrijving) || '—'}
                          {f.soort === 'voorschot' && <span className="vd-chip chip-blauw" style={{ marginLeft: 6 }}>voorschot</span>}
                          {f.soort === 'eind' && <span className="vd-chip chip-blauw" style={{ marginLeft: 6 }}>eind</span>}
                          {f.soort === 'credit' && <span className="vd-chip chip-amber" style={{ marginLeft: 6 }}>creditnota</span>}
                        </td>
                        <td className="mono" style={{ color: 'var(--text-soft)', fontSize: '.78rem' }}>{f.factuurnummer ?? <em>Concept</em>}</td>
                        <td className="mono" style={{ color: 'var(--text-mute)', fontSize: '.78rem' }}>{datumNL(f.factuurdatum)}</td>
                        <td className="mono" style={{ fontSize: '.78rem', color: teLaat ? 'var(--red)' : 'var(--text-mute)', fontWeight: teLaat ? 700 : 400 }}>
                          {datumNL(vervalDatum)}
                        </td>
                        <td className="mono" style={{ fontWeight: 700, color: 'var(--navy)', textAlign: 'right' }}>{formatEuro(totalen.inclBtw)}</td>
                        <td><StatusBadge status={teLaat ? 'te_laat' : f.status} /></td>
                        <td onClick={e => e.stopPropagation()}>
                          <div className="row-actions">
                            {magWeg(f) && (
                              <button className="btn-row-del" title="Concept verwijderen" disabled={busy} onClick={() => verwijder(f)}>
                                <Icon name="trash" size={15} />
                              </button>
                            )}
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
            {lijst.map((f: any) => {
              const totalen = berekenTotalen(f.regels ?? [], 0, f.btw_pct)
              const vervalDatum = new Date(f.factuurdatum)
              vervalDatum.setDate(vervalDatum.getDate() + (f.betalingstermijn ?? 14))
              const teLaat = f.status === 'verstuurd' && f.soort !== 'credit' && vervalDatum < new Date()
              return (
                <div key={f.id} className="klus-card" onClick={() => router.push(`/facturen/${f.id}`)}>
                  <div className="klus-card-top">
                    <div style={{ minWidth: 0 }}>
                      <div className="klus-card-naam">{f.klant_naam}</div>
                      <div className="klus-card-meta">
                        {f.factuurnummer ?? 'Concept'}{f.soort === 'credit' ? ' (creditnota)' : ''} · <span style={{ color: teLaat ? 'var(--red)' : undefined, fontWeight: teLaat ? 700 : undefined }}>vervalt {datumNL(vervalDatum)}</span>
                      </div>
                    </div>
                    <div className="klus-card-side">
                      <StatusBadge status={teLaat ? 'te_laat' : f.status} />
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
