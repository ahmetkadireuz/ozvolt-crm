'use client'

import { useState } from 'react'
import { splitsLocatie } from '@/lib/klant-zakelijk'

export type ProfielKlant = {
  naam: string; email: string | null; telefoon: string | null; locatie: string | null
  type?: string | null; adres?: string | null; postcode?: string | null; plaats?: string | null
  contactpersoon?: string | null; kvk_nummer?: string | null; btw_nummer?: string | null
}
type Klant = { naam: string; email: string; telefoon: string; adres: string; postcode: string; plaats: string; contactpersoon: string }

function beginWaarden(k: ProfielKlant): Klant {
  const los = k.adres || k.postcode || k.plaats
    ? { adres: k.adres ?? '', postcode: k.postcode ?? '', plaats: k.plaats ?? '' }
    : splitsLocatie(k.locatie)
  return { naam: k.naam ?? '', email: k.email ?? '', telefoon: k.telefoon ?? '', contactpersoon: k.contactpersoon ?? '', ...los }
}

export default function ProfielForm({ klantId, klant }: { klantId: number; klant: ProfielKlant }) {
  const zakelijk = klant.type === 'Zakelijk'
  const [form, setForm] = useState<Klant>(() => beginWaarden(klant))
  const [bezig, setBezig] = useState(false)
  const [succes, setSucces] = useState(false)
  const [error, setError] = useState('')

  function set(field: keyof Klant, val: string) {
    setForm(f => ({ ...f, [field]: val }))
    setSucces(false)
  }

  async function opslaan(e: React.FormEvent) {
    e.preventDefault()
    setBezig(true)
    setError('')
    const res = await fetch('/api/klant/profiel', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    })
    if (res.ok) {
      setSucces(true)
    } else {
      const data = await res.json().catch(() => ({}))
      setError(data?.error || 'Opslaan mislukt. Probeer het opnieuw.')
    }
    setBezig(false)
  }

  return (
    <form onSubmit={opslaan}>
      <Veld label={zakelijk ? 'Bedrijfsnaam' : 'Naam'} value={form.naam} onChange={v => set('naam', v)} />
      {zakelijk && <Veld label="Contactpersoon" value={form.contactpersoon} onChange={v => set('contactpersoon', v)} />}
      {zakelijk && (klant.kvk_nummer || klant.btw_nummer) && (
        <div style={{ marginBottom: 16, fontSize: 13, color: '#475569', lineHeight: 1.7 }}>
          {klant.kvk_nummer && <div>KvK-nummer: <b style={{ color: '#0d1b3e' }}>{klant.kvk_nummer}</b></div>}
          {klant.btw_nummer && <div>Btw-nummer: <b style={{ color: '#0d1b3e' }}>{klant.btw_nummer}</b></div>}
          <div style={{ fontSize: 12, color: '#94a3b8' }}>Klopt dit niet? Laat het ons weten, dan passen wij het aan.</div>
        </div>
      )}
      <Veld label="E-mailadres" type="email" value={form.email} onChange={v => set('email', v)} />
      <Veld label="Telefoonnummer" type="tel" value={form.telefoon} onChange={v => set('telefoon', v)} />
      <Veld label="Adres (straat en huisnummer)" value={form.adres} onChange={v => set('adres', v)} />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 12 }}>
        <Veld label="Postcode" value={form.postcode} onChange={v => set('postcode', v)} />
        <Veld label="Plaats" value={form.plaats} onChange={v => set('plaats', v)} />
      </div>

      {error && <p style={{ color: '#dc2626', fontSize: 13, margin: '0 0 12px' }}>{error}</p>}
      {succes && <p style={{ color: '#16a34a', fontSize: 13, margin: '0 0 12px' }}>✓ Gegevens opgeslagen</p>}

      <button
        type="submit"
        disabled={bezig}
        style={{
          padding: '11px 24px', borderRadius: 8,
          background: bezig ? '#94a3b8' : '#0d1b3e',
          color: '#fff', fontWeight: 700, fontSize: 14,
          border: 'none', cursor: bezig ? 'wait' : 'pointer',
        }}
      >
        {bezig ? 'Opslaan...' : 'Gegevens opslaan'}
      </button>
    </form>
  )
}

function Veld({ label, value, onChange, type = 'text' }: { label: string; value: string; onChange: (v: string) => void; type?: string }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#475569', marginBottom: 4 }}>{label}</label>
      <input
        type={type}
        value={value}
        onChange={e => onChange(e.target.value)}
        style={{
          width: '100%', padding: '10px 14px', borderRadius: 8,
          border: '1px solid #cbd5e1', fontSize: 14,
          fontFamily: 'Inter, sans-serif', outline: 'none',
          boxSizing: 'border-box',
        }}
      />
    </div>
  )
}
