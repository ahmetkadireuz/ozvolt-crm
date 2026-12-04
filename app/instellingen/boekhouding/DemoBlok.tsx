'use client'

import { useState } from 'react'
import Icon from '@/components/Icon'
import CopyKnop from './CopyKnop'

type Props = { bestaand: { klantId: number; email: string | null } | null }

// Demo-klant voor de Rabobank-beoordeling: aanmaken (idempotent) en een portaallink maken
export default function DemoBlok({ bestaand }: Props) {
  const [email, setEmail] = useState(bestaand?.email ?? '')
  const [bezig, setBezig] = useState<'maken' | 'link' | null>(null)
  const [klantId, setKlantId] = useState<number | null>(bestaand?.klantId ?? null)
  const [klusId, setKlusId] = useState<number | null>(null)
  const [link, setLink] = useState<string | null>(null)
  const [fout, setFout] = useState<string | null>(null)

  async function maak() {
    setBezig('maken'); setFout(null)
    try {
      const res = await fetch('/api/demo/rabo', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
      setKlantId(data.klantId); setKlusId(data.klusId)
    } catch (err: any) {
      setFout(err?.message ?? 'Mislukt')
    } finally { setBezig(null) }
  }

  async function maakLink() {
    if (!klantId) return
    setBezig('link'); setFout(null)
    try {
      const res = await fetch('/api/klant/sessie-aanmaken', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ klantId }),
      })
      const data = await res.json().catch(() => ({}))
      if (!data.link) throw new Error(data.error ?? 'Geen link ontvangen')
      setLink(data.link)
    } catch (err: any) {
      setFout(err?.message ?? 'Mislukt')
    } finally { setBezig(null) }
  }

  return (
    <div className="card" style={{ marginBottom: 16, borderLeft: '4px solid #ea580c' }}>
      <div className="section-label">Demo-klant voor de Rabobank-beoordeling</div>
      <p style={{ fontSize: '.86rem', color: 'var(--text-2)', lineHeight: 1.7, margin: '0 0 12px' }}>
        Maakt eenmalig de klant &quot;Demo Rabobank Beoordeling&quot; met een project, een geaccepteerde 50/50-offerte en
        twee facturen (DEMO-001 betaald, DEMO-002 open). Demo-gegevens worden <strong>nooit gemaild</strong>, krijgen geen
        Tikkie, gaan niet naar Moneybird en tellen niet mee in dashboard of fiscaal. Opnieuw klikken maakt niets dubbel.
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          type="email" className="form-ctrl" placeholder="E-mailadres demo-klant (optioneel, er wordt niets naartoe gemaild)"
          value={email} onChange={e => setEmail(e.target.value)} style={{ flex: '1 1 280px' }}
        />
        <button className="btn btn-ghost btn-sm" onClick={maak} disabled={bezig !== null}>
          <Icon name="plus" size={16} /> {bezig === 'maken' ? 'Bezig…' : klantId ? 'Bijwerken / controleren' : 'Demo-klant aanmaken'}
        </button>
      </div>
      {klantId && (
        <div style={{ marginTop: 12, fontSize: '.84rem', display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
          <a href={`/klanten/${klantId}`} className="btn-link">Klant openen →</a>
          {klusId && <a href={`/klussen/${klusId}`} className="btn-link">Project openen →</a>}
          <button className="btn btn-primary btn-sm" onClick={maakLink} disabled={bezig !== null}>
            {bezig === 'link' ? 'Bezig…' : 'Portaallink maken'}
          </button>
        </div>
      )}
      {link && (
        <div style={{ marginTop: 10, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <code style={{ background: 'var(--surface-mute)', borderRadius: 6, padding: '6px 10px', fontSize: '.78rem', color: 'var(--text)', wordBreak: 'break-all', flex: '1 1 320px' }}>{link}</code>
          <CopyKnop tekst={link} />
          <div style={{ fontSize: '.76rem', color: 'var(--text-soft)', width: '100%' }}>
            Een jaar geldig. Stuur deze link zelf naar het adres dat de Rabobank opgeeft; het CRM mailt hem niet.
          </div>
        </div>
      )}
      {fout && <div style={{ marginTop: 10, color: '#dc2626', fontSize: '.84rem' }}>✗ {fout}</div>}
    </div>
  )
}
