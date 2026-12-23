'use client'

import { useEffect, useState } from 'react'
import Icon from '@/components/Icon'

type Soort = 'betaling' | 'offerte_geaccepteerd' | 'betaalprobleem' | 'offerte_geopend' | 'beveiliging'
const SOORTEN: { soort: Soort; label: string; uitleg: string }[] = [
  { soort: 'betaling', label: 'Betalingen', uitleg: 'Een klant heeft een factuur betaald (iDEAL | Wero, overschrijving of Tikkie)' },
  { soort: 'offerte_geaccepteerd', label: 'Offertes geaccepteerd', uitleg: 'Een klant heeft een offerte getekend' },
  { soort: 'betaalprobleem', label: 'Betaalproblemen', uitleg: 'Een betaling wijkt af of kon niet worden gestart' },
  { soort: 'offerte_geopend', label: 'Offerte geopend', uitleg: 'Een klant opent een verstuurde offerte voor het eerst' },
  { soort: 'beveiliging', label: 'Beveiliging', uitleg: 'Iemand logt in vanaf een nieuw apparaat, of er zijn veel mislukte inlogpogingen' },
]

type Stand = 'laden' | 'niet-ondersteund' | 'beginscherm' | 'uit' | 'aan' | 'geblokkeerd' | 'bezig'

function base64NaarBytes(b64: string) {
  const padding = '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + padding).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, c => c.charCodeAt(0))
}

function isIos() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
}

function isBeginschermApp() {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true
}

// Zet pushmeldingen op dit apparaat aan of uit (iPhone: alleen vanuit het CRM-icoon op het beginscherm).
export default function PushMeldingenKnop() {
  const [stand, setStand] = useState<Stand>('laden')
  const [fout, setFout] = useState<string | null>(null)
  const [instellingen, setInstellingen] = useState<Record<Soort, boolean> | null>(null)
  const [testStatus, setTestStatus] = useState<string | null>(null)

  useEffect(() => {
    fetch('/api/push/instellingen', { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d?.instellingen) setInstellingen(d.instellingen) })
      .catch(() => {})
  }, [])

  async function wissel(soort: Soort) {
    if (!instellingen) return
    const aan = !instellingen[soort]
    setInstellingen({ ...instellingen, [soort]: aan })
    const res = await fetch('/api/push/instellingen', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ soort, aan }),
    }).catch(() => null)
    const d = res?.ok ? await res.json().catch(() => null) : null
    if (d?.instellingen) setInstellingen(d.instellingen)
    else { setInstellingen({ ...instellingen, [soort]: !aan }); setFout('Instelling opslaan mislukt') }
  }

  async function testmelding() {
    setTestStatus('Versturen…'); setFout(null)
    try {
      const reg = await navigator.serviceWorker.getRegistration('/sw.js')
      const sub = await reg?.pushManager.getSubscription()
      if (!sub) { setStand('uit'); setTestStatus(null); return }
      const res = await fetch('/api/push/abonneren', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscription: sub.toJSON(), test: 'handmatig' }),
      })
      if (!res.ok) throw new Error('Versturen mislukt')
      setTestStatus('Testmelding verstuurd')
    } catch (err: any) {
      setTestStatus(null); setFout(err?.message ?? 'Versturen mislukt')
    }
  }

  useEffect(() => {
    (async () => {
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        setStand(isIos() && !isBeginschermApp() ? 'beginscherm' : 'niet-ondersteund'); return
      }
      if (Notification.permission === 'denied') { setStand('geblokkeerd'); return }
      const reg = await navigator.serviceWorker.register('/sw.js')
      const sub = await reg.pushManager.getSubscription()
      setStand(sub ? 'aan' : 'uit')
    })().catch(() => setStand('niet-ondersteund'))
  }, [])

  async function aanzetten() {
    setFout(null); setStand('bezig')
    try {
      const toestemming = await Notification.requestPermission()
      if (toestemming !== 'granted') { setStand(toestemming === 'denied' ? 'geblokkeerd' : 'uit'); return }
      const reg = await navigator.serviceWorker.register('/sw.js')
      await navigator.serviceWorker.ready
      const { publicKey } = await fetch('/api/push/abonneren').then(r => r.json())
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64NaarBytes(publicKey) })
      const res = await fetch('/api/push/abonneren', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscription: sub.toJSON(), test: true }),
      })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Opslaan mislukt')
      setStand('aan')
    } catch (err: any) {
      setFout(err?.message ?? 'Aanzetten mislukt'); setStand('uit')
    }
  }

  async function uitzetten() {
    setStand('bezig')
    try {
      const reg = await navigator.serviceWorker.getRegistration('/sw.js')
      const sub = await reg?.pushManager.getSubscription()
      if (sub) {
        await fetch('/api/push/abonneren', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) })
        await sub.unsubscribe()
      }
    } finally { setStand('uit') }
  }

  const tekst: Record<Stand, string> = {
    laden: '',
    'niet-ondersteund': 'Pushmeldingen werken niet in deze browser.',
    beginscherm: 'Open het CRM via het Ozvolt-icoon op je beginscherm om meldingen aan te zetten (Safari → Deel → Zet op beginscherm).',
    uit: 'Krijg een melding op dit apparaat als een klant betaalt, een offerte accepteert of opent.',
    aan: 'Meldingen staan aan op dit apparaat.',
    geblokkeerd: 'Meldingen zijn geblokkeerd. Zet ze aan bij Instellingen → Meldingen → Ozvolt.',
    bezig: 'Even geduld…',
  }
  if (stand === 'laden') return null

  return (
    <div className="card" style={{ padding: 16, marginBottom: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <Icon name="bell" size={18} />
        <div style={{ flex: 1, minWidth: 200, fontSize: '.85rem' }}>
          <div style={{ fontWeight: 600 }}>Pushmeldingen op je telefoon</div>
          <div style={{ color: 'var(--text-soft)' }}>{tekst[stand]}</div>
          {fout && <div style={{ color: 'var(--red)', marginTop: 4 }}>{fout}</div>}
          {testStatus && <div style={{ color: 'var(--green)', marginTop: 4 }}>{testStatus}</div>}
        </div>
        {(stand === 'uit' || stand === 'bezig') && (
          <button type="button" className="btn btn-primary btn-sm" onClick={aanzetten} disabled={stand === 'bezig'}>Meldingen aanzetten</button>
        )}
        {stand === 'aan' && (
          <>
            <button type="button" className="btn btn-ghost btn-sm" onClick={testmelding} disabled={testStatus === 'Versturen…'}>Testmelding sturen</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={uitzetten}>Uitzetten</button>
          </>
        )}
      </div>

      {instellingen && (
        <div style={{ marginTop: 14, borderTop: '1px solid var(--line)', paddingTop: 10 }}>
          <div style={{ fontSize: '.75rem', fontWeight: 600, color: 'var(--text-mute)', textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 4 }}>
            Waarvoor wil je een push?
          </div>
          {SOORTEN.map(({ soort, label, uitleg }) => {
            const aan = instellingen[soort]
            return (
              <label key={soort} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0', cursor: 'pointer', fontSize: '.85rem' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 500 }}>{label}</div>
                  <div style={{ color: 'var(--text-soft)', fontSize: '.78rem' }}>{uitleg}</div>
                </div>
                <button
                  type="button" role="switch" aria-checked={aan} aria-label={label} onClick={() => wissel(soort)}
                  style={{
                    flexShrink: 0, width: 40, height: 24, borderRadius: 999, border: 'none', padding: 2, cursor: 'pointer',
                    background: aan ? 'var(--primary)' : 'var(--line-strong)', transition: 'background .15s',
                  }}
                >
                  <span style={{
                    display: 'block', width: 20, height: 20, borderRadius: '50%', background: '#fff',
                    transform: aan ? 'translateX(16px)' : 'translateX(0)', transition: 'transform .15s',
                    boxShadow: '0 1px 2px rgba(0,0,0,.2)',
                  }} />
                </button>
              </label>
            )
          })}
        </div>
      )}

      <div style={{ marginTop: 12, padding: '10px 12px', borderRadius: 8, background: 'var(--surface-mute)', fontSize: '.78rem', color: 'var(--text-2)' }}>
        <strong>iPhone:</strong> push werkt alleen als het CRM als app op je beginscherm staat. Open het CRM in Safari,
        tik op Deel → &lsquo;Zet op beginscherm&rsquo;, open daarna het CRM via dat icoon en tik daar op &lsquo;Meldingen aanzetten&rsquo;.
      </div>
    </div>
  )
}
