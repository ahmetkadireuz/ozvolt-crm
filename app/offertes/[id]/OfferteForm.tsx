'use client'

import { useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import RegelEditor from '@/components/RegelEditor'
import WerkafsprakenEditor, { type WaItem, type Bijlage } from '@/components/WerkafsprakenEditor'
import UitgangspuntenOptiesEditor from '@/components/UitgangspuntenOptiesEditor'
import Icon from '@/components/Icon'
import KlantProjectInfo from '@/components/KlantProjectInfo'
import { parseUoItems, type UoItem } from '@/lib/uitgangspunten'
import type { RegelItem } from '@/lib/utils'

export default function OfferteForm({ offerte, offerteId, eigenaar = false }: { offerte: any; offerteId: number; eigenaar?: boolean }) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [regels, setRegels] = useState<RegelItem[]>(offerte.regels ?? [])
  const [kortingPct, setKortingPct] = useState(Number(offerte.korting_pct))
  const [btwPct, setBtwPct] = useState(Number(offerte.btw_pct))
  const [waItems, setWaItems] = useState<WaItem[]>(offerte.wa_items ?? [])
  const [uoItems, setUoItems] = useState<UoItem[]>(() => parseUoItems(offerte.uo_items))
  const [bijlagen, setBijlagen] = useState<Bijlage[]>(offerte.bijlagen ?? [])

  const vergrendeld = !!offerte.accepted_at
  const vervangen = offerte.status === 'vervangen'
  const [melding, setMelding] = useState<string | null>(null)

  async function saveForm(fd: FormData) {
    const res = await fetch(`/api/offertes/${offerteId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        datum: fd.get('datum'),
        geldig_tot: fd.get('geldig_tot'),
        notities: fd.get('notities'),
        regels,
        korting_pct: kortingPct,
        btw_pct: btwPct,
        wa_items: waItems,
        uo_items: uoItems,
      }),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      setMelding(data?.error ?? 'Opslaan mislukt')
    } else {
      setMelding(null)
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSaving(true)
    const fd = new FormData(e.currentTarget)
    await saveForm(fd)
    setSaving(false)
    router.refresh()
  }

  const formRef = useRef<HTMLFormElement>(null)

  async function handlePdf() {
    if (!formRef.current) return
    setSaving(true)
    await saveForm(new FormData(formRef.current))
    setSaving(false)
    window.open(`/api/offertes/${offerteId}/pdf`, '_blank')
    router.refresh()
  }

  return (
    <form onSubmit={handleSubmit} ref={formRef}>
      {vergrendeld && (
        <div className="card" style={{ marginBottom: 16, borderLeft: '4px solid #16a34a', fontSize: '.84rem', color: 'var(--text-2)' }}>
          <strong style={{ color: 'var(--tint-green)' }}>Getekend — vergrendeld.</strong> Regels, prijzen en korting liggen vast.
          Alleen de werkafspraken kun je nog bijwerken. Voor andere wijzigingen maak je een nieuwe offerte.
        </div>
      )}
      {vervangen && (
        <div className="card" style={{ marginBottom: 16, borderLeft: '4px solid var(--line-strong)', fontSize: '.84rem', color: 'var(--text-2)' }}>
          <strong>Vervangen.</strong> Deze offerte is vervangen door een nieuwere versie en kan niet meer getekend of gewijzigd worden.
        </div>
      )}
      {melding && !vergrendeld && (
        <div className="card" style={{ marginBottom: 16, borderLeft: '4px solid #dc2626', fontSize: '.84rem' }}>{melding}</div>
      )}
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="section-label">Gegevens</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <KlantProjectInfo document={offerte} />
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label">Datum</label>
            <input className="form-ctrl" type="date" name="datum" defaultValue={offerte.datum?.slice(0, 10)} />
          </div>
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label">Geldig tot</label>
            <input className="form-ctrl" type="date" name="geldig_tot" defaultValue={offerte.geldig_tot?.slice(0, 10)} />
          </div>
        </div>
        <div className="form-group" style={{ marginTop: 12, marginBottom: 0 }}>
          <label className="form-label">Notities (intern)</label>
          <div style={{ fontSize: '.74rem', color: 'var(--text-soft)', marginBottom: 4 }}>Alleen zichtbaar voor Ozvolt</div>
          <textarea className="form-ctrl" name="notities" defaultValue={offerte.notities ?? ''} rows={3} />
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="section-label">Regeloverzicht</div>
        <RegelEditor
          initialRegels={offerte.regels ?? []}
          kortingBedrag={Number(offerte.korting_pct)}
          btwPct={Number(offerte.btw_pct)}
          onChange={(r, k, b) => { setRegels(r); setKortingPct(k); setBtwPct(b) }}
          productKiezer
          toonMarge={eigenaar}
        />
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="section-label">Uitgangspunten &amp; opties</div>
        <div style={{ fontSize: '.78rem', color: 'var(--text-soft)', marginBottom: 12 }}>
          Eisen/uitgangspunten van onze kant en optioneel meerwerk. Opties tellen niet mee in het totaal; de klant ziet ze alleen.
        </div>
        <UitgangspuntenOptiesEditor
          initialItems={uoItems}
          btwPct={btwPct}
          disabled={vergrendeld}
          onChange={setUoItems}
        />
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="section-label">Werkafspraken</div>
        <div style={{ fontSize: '.78rem', color: 'var(--text-soft)', marginBottom: 12 }}>
          Wat doet Ozvolt, wat doet de klant? Voeg per punt toe wie verantwoordelijk is.
        </div>
        <WerkafsprakenEditor
          initialItems={waItems}
          initialBijlagen={bijlagen}
          offerteId={offerteId}
          showBijlagen={false}
          onChange={(items, bijen) => { setWaItems(items); setBijlagen(bijen) }}
        />
      </div>

      <div style={{ display: 'flex', gap: 10 }}>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          <Icon name="check" size={18} />
          {saving ? 'Opslaan…' : 'Offerte opslaan'}
        </button>
        <button type="button" className="btn btn-ghost" disabled={saving} onClick={handlePdf}>
          <Icon name="download" size={18} />
          {saving ? 'Opslaan…' : 'PDF bekijken'}
        </button>
      </div>
    </form>
  )
}
