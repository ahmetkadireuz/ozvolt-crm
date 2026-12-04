'use client'

import { useState } from 'react'
import Icon from '@/components/Icon'
import CopyKnop from './CopyKnop'

type Props = {
  env: { naam: string; aanwezig: boolean }[]
  omgeving: 'sandbox' | 'productie'
  provider: 'overschrijving' | 'rabo'
  webhookUrl: string
}

// Rabo Smart Pay: alleen ja/nee per env-variabele, nooit de waarden zelf
export default function RaboBlok({ env, omgeving, provider, webhookUrl }: Props) {
  const [bezig, setBezig] = useState(false)
  const [test, setTest] = useState<{ ok: boolean; melding: string } | null>(null)

  async function testen() {
    setBezig(true)
    try {
      const res = await fetch('/api/rabo/test', { method: 'POST' })
      const data = await res.json().catch(() => ({}))
      setTest({ ok: !!data.ok, melding: data.melding ?? data.error ?? `✗ Onbekende fout (HTTP ${res.status})` })
    } catch (err: any) {
      setTest({ ok: false, melding: '✗ ' + (err?.message ?? 'Verbinding mislukt') })
    } finally {
      setBezig(false)
    }
  }

  return (
    <div className="card" style={{ marginBottom: 16, borderLeft: '4px solid #cc0066' }}>
      <div className="section-label">Rabo Smart Pay (iDEAL | Wero)</div>
      <p style={{ fontSize: '.86rem', color: 'var(--text-2)', lineHeight: 1.7, margin: '0 0 12px' }}>
        Standaard (<code>BETAAL_PROVIDER=overschrijving</code>) betaalt de klant alleen per overschrijving (IBAN + QR).
        Met <code>BETAAL_PROVIDER=rabo</code> krijgt elke (deel)factuur één vaste betaallink (<code>/betalen/…</code>).
        Pas als de klant op &quot;Betalen&quot; klikt maakt het CRM een Rabo-order voor het bedrag dat dan op de factuur staat.
        De webhook zet de factuur op betaald; de boeking in Moneybird loopt via de bankkoppeling.
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 6, marginBottom: 12 }}>
        {env.map(e => (
          <div key={e.naam} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '.82rem' }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: e.aanwezig ? 'var(--green)' : 'var(--text-soft)', flexShrink: 0 }} />
            <code style={{ color: 'var(--text)' }}>{e.naam}</code>
            <span style={{ color: e.aanwezig ? 'var(--tint-green)' : 'var(--text-soft)', fontWeight: 700 }}>{e.aanwezig ? 'ja' : 'nee'}</span>
          </div>
        ))}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '.82rem' }}>
          <span style={{ color: 'var(--text-mute)' }}>Omgeving:</span>
          <strong style={{ color: omgeving === 'sandbox' ? 'var(--tint-amber)' : 'var(--text)' }}>{omgeving}</strong>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '.82rem' }}>
          <span style={{ color: 'var(--text-mute)' }}>Actieve betaalknop:</span>
          <strong style={{ color: provider === 'rabo' ? '#cc0066' : 'var(--text)' }}>{provider === 'rabo' ? 'Rabo (iDEAL | Wero)' : 'Alleen overschrijving (IBAN + QR)'}</strong>
        </div>
      </div>

      <div style={{ fontSize: '.82rem', color: 'var(--text-2)', marginBottom: 6 }}>
        Webhook-URL voor het Smart Pay Dashboard (Instellingen → Webhook):
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
        <code style={{ background: 'var(--surface-mute)', borderRadius: 6, padding: '6px 10px', fontSize: '.78rem', color: 'var(--text)', wordBreak: 'break-all', flex: '1 1 320px' }}>
          {webhookUrl}
        </code>
        <CopyKnop tekst={webhookUrl} />
      </div>

      <button className="btn btn-ghost btn-sm" onClick={testen} disabled={bezig}>
        <Icon name="refresh" size={16} /> {bezig ? 'Bezig…' : 'Test koppeling'}
      </button>
      {test && (
        <div style={{ marginTop: 10, fontSize: '.84rem', color: test.ok ? 'var(--tint-green)' : '#dc2626' }}>{test.melding}</div>
      )}
    </div>
  )
}
