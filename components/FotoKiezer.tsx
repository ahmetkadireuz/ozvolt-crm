'use client'

import { useRef, useState } from 'react'
import Icon from '@/components/Icon'
import { uploadFoto } from '@/lib/foto-verkleinen'

export type FotoWaarde = { url: string; alt: string; bijschrift?: string }

// Foto kiezen, verkleinen, uploaden en een alt-tekst geven. Gedeeld door de offerte
// (omslag, schouw), de productlijst en de instellingen.
export default function FotoKiezer({ waarde, onChange, endpoint, extra = {}, label, uitleg, maxZijde = 2000, bijschrift = false, disabled = false, contain = false }: {
  waarde: FotoWaarde | null
  onChange: (w: FotoWaarde | null) => void
  endpoint: string
  extra?: Record<string, string>
  label: string
  uitleg?: string
  maxZijde?: number
  bijschrift?: boolean
  disabled?: boolean
  /** Productfoto: vrijstaand tonen in plaats van bijgesneden */
  contain?: boolean
}) {
  const invoer = useRef<HTMLInputElement>(null)
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState('')

  async function kies(file: File | undefined) {
    if (!file) return
    setBezig(true); setFout('')
    try {
      const url = await uploadFoto(endpoint, file, extra, maxZijde)
      onChange({ url, alt: waarde?.alt ?? '', ...(bijschrift ? { bijschrift: waarde?.bijschrift ?? '' } : {}) })
    } catch (e: any) {
      setFout(e?.message ?? 'Uploaden mislukt')
    } finally {
      setBezig(false)
      if (invoer.current) invoer.current.value = ''
    }
  }

  return (
    <div className="form-group">
      <label className="form-label">{label}</label>
      {uitleg && <div style={{ fontSize: '.74rem', color: 'var(--text-soft)', margin: '-2px 0 6px' }}>{uitleg}</div>}
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        {waarde?.url ? (
          <img src={waarde.url} alt={waarde.alt || label}
            style={{ width: 132, height: 96, objectFit: contain ? 'contain' : 'cover', borderRadius: 10, border: '1px solid var(--line)', background: contain ? '#fff' : 'var(--surface-2, #f4f6f9)', flexShrink: 0 }} />
        ) : (
          <div style={{ width: 132, height: 96, borderRadius: 10, border: '1px dashed var(--line-strong, var(--line))', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-soft)', flexShrink: 0, fontSize: '.74rem' }}>
            Geen foto
          </div>
        )}
        <div style={{ flex: '1 1 200px', minWidth: 0, display: 'grid', gap: 8 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-ghost btn-sm" disabled={disabled || bezig} onClick={() => invoer.current?.click()}>
              <Icon name="upload" size={15} /> {bezig ? 'Uploaden…' : waarde?.url ? 'Andere foto' : 'Foto kiezen'}
            </button>
            {waarde?.url && (
              <button type="button" className="btn btn-ghost btn-sm" disabled={disabled || bezig} onClick={() => onChange(null)}>
                <Icon name="trash" size={15} /> Weghalen
              </button>
            )}
          </div>
          {waarde?.url && (
            <input className="form-ctrl" placeholder="Alt-tekst: wat staat er op de foto?" value={waarde.alt} disabled={disabled} maxLength={200}
              onChange={e => onChange({ ...waarde, alt: e.target.value })} />
          )}
          {waarde?.url && bijschrift && (
            <input className="form-ctrl" placeholder="Bijschrift (optioneel), bv. Meterkast" value={waarde.bijschrift ?? ''} disabled={disabled} maxLength={200}
              onChange={e => onChange({ ...waarde, bijschrift: e.target.value })} />
          )}
          {fout && <div style={{ fontSize: '.78rem', color: 'var(--red, #dc2626)' }}>{fout}</div>}
        </div>
      </div>
      <input ref={invoer} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => kies(e.target.files?.[0])} />
    </div>
  )
}
