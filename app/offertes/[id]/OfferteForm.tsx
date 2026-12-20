'use client'

import { useEffect, useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import RegelEditor from '@/components/RegelEditor'
import WerkafsprakenEditor, { type WaItem, type Bijlage } from '@/components/WerkafsprakenEditor'
import UitgangspuntenOptiesEditor from '@/components/UitgangspuntenOptiesEditor'
import ThuisbatterijEditor, { naarRuw, type BatterijStandaard } from '@/components/ThuisbatterijEditor'
import { berekenTotalen } from '@/lib/utils'
import { batterijIngevuld, leesBatterij } from '@/lib/thuisbatterij'
import Icon from '@/components/Icon'
import { parseUoItems, type UoItem } from '@/lib/uitgangspunten'
import type { RegelItem } from '@/lib/utils'

export default function OfferteForm({ offerte, offerteId, eigenaar = false, onLive }: {
  offerte: any; offerteId: number; eigenaar?: boolean
  /** Live meerekenen: regels/korting/btw zoals ze nu in de editor staan (nog niet opgeslagen) */
  onLive?: (regels: RegelItem[], korting: number, btw: number) => void
}) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [regels, setRegels] = useState<RegelItem[]>(offerte.regels ?? [])
  const [kortingPct, setKortingPct] = useState(Number(offerte.korting_pct))
  const [btwPct, setBtwPct] = useState(Number(offerte.btw_pct))
  const [waItems, setWaItems] = useState<WaItem[]>(offerte.wa_items ?? [])
  const [uoItems, setUoItems] = useState<UoItem[]>(() => parseUoItems(offerte.uo_items))
  const [bijlagen, setBijlagen] = useState<Bijlage[]>(offerte.bijlagen ?? [])
  // Alleen meesturen als het blok Thuisbatterij is aangeraakt
  const [batterij, setBatterij] = useState<Record<string, any> | undefined>(undefined)
  const batterijGevuld = batterijIngevuld(leesBatterij(offerte.batterij))
  // Bij "Standaard invullen" worden regels en blok opnieuw neergezet (nieuwe key = verse editor)
  const [versie, setVersie] = useState(0)
  const [regelVersie, setRegelVersie] = useState(0)
  const [batterijBegin, setBatterijBegin] = useState<unknown>(offerte.batterij)
  const [regelsBegin, setRegelsBegin] = useState<RegelItem[]>(offerte.regels ?? [])

  function standaardToepassen(st: BatterijStandaard) {
    const nieuweRegels: RegelItem[] = (st.regels ?? []).map(r => ({ ...r }))
    const ruw = naarRuw(st.batterij)
    // Btw-teruggaaf aan zonder bedrag: de btw van deze regels als indicatie
    if (ruw.btw?.aan && !ruw.btw.teruggaaf) {
      const btw = berekenTotalen(nieuweRegels, kortingPct, btwPct).btw
      if (btw > 0) ruw.btw.teruggaaf = String(Math.round(btw * 100) / 100).replace('.', ',')
    }
    setRegels(nieuweRegels); setRegelsBegin(nieuweRegels)
    setBatterij(ruw); setBatterijBegin(ruw)
    setVersie(v => v + 1)
  }

  // Aantal modules gewijzigd: de regel van die batterijmodule krijgt hetzelfde aantal
  function batterijGewijzigd(ruw: Record<string, any>) {
    setBatterij(ruw)
    const moduleId = Number(ruw.module_id)
    const aantal = parseInt(String(ruw.modules ?? ''))
    if (!moduleId || !aantal || aantal < 1) return
    const i = regels.findIndex(r => Number(r.product_id) === moduleId)
    if (i < 0 || Number(regels[i].aantal) === aantal) return
    const nieuw = regels.map((r, j) => (j === i ? { ...r, aantal } : r))
    setRegels(nieuw); setRegelsBegin(nieuw)
    setRegelVersie(v => v + 1)
  }

  const vergrendeld = !!offerte.accepted_at
  const vervangen = offerte.status === 'vervangen'
  const [melding, setMelding] = useState<string | null>(null)
  const [regelFout, setRegelFout] = useState<string | null>(null)

  useEffect(() => { onLive?.(regels, kortingPct, btwPct) }, [regels, kortingPct, btwPct, onLive])

  /** true = opgeslagen */
  async function saveForm(fd: FormData): Promise<boolean> {
    // Ongeldig bedrag of korting: niet opslaan (niets stil omzetten naar 0 of € 1,23)
    if (regelFout && !vergrendeld) { setMelding(`Niet opgeslagen — ${regelFout}`); return false }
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
        batterij,
      }),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      setMelding(data?.error ?? 'Opslaan mislukt')
      return false
    }
    setMelding(null)
    return true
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
    const ok = await saveForm(new FormData(formRef.current))
    setSaving(false)
    if (ok || vergrendeld) window.open(`/api/offertes/${offerteId}/pdf`, '_blank')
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
      <div className="zk" style={{ marginBottom: 12 }} aria-label="Gegevens">
        <div className="doc-datums">
          <div className="form-group">
            <label className="form-label">Datum</label>
            <input className="form-ctrl" type="date" name="datum" defaultValue={offerte.datum?.slice(0, 10)} />
          </div>
          <div className="form-group">
            <label className="form-label">Geldig tot</label>
            <input className="form-ctrl" type="date" name="geldig_tot" defaultValue={offerte.geldig_tot?.slice(0, 10)} />
          </div>
        </div>
        <details className="mini-meer" open={!!offerte.notities} style={{ marginTop: 8 }}>
          <summary>{offerte.notities ? 'Interne notities (alleen voor Ozvolt)' : '+ interne notitie'}</summary>
          <textarea className="form-ctrl" name="notities" defaultValue={offerte.notities ?? ''} rows={2} />
        </details>
      </div>

      <div className="zk" style={{ marginBottom: 12 }}>
        <h2 className="zk-kop">Regels</h2>
        <RegelEditor
          key={`regels-${versie}-${regelVersie}`}
          initialRegels={regelsBegin}
          kortingBedrag={kortingPct}
          btwPct={btwPct}
          onChange={(r, k, b) => { setRegels(r); setKortingPct(k); setBtwPct(b) }}
          onFout={setRegelFout}
          productKiezer
          toonMarge={eigenaar}
        />
      </div>

      <details className="zk zk-meer" style={{ marginBottom: 12 }} open={uoItems.length > 0}>
        <summary>Uitgangspunten &amp; opties{uoItems.length > 0 && <small style={{ fontWeight: 500, color: 'var(--text-soft)', marginLeft: 'auto' }}>{uoItems.length}</small>}</summary>
        <div style={{ fontSize: '.76rem', color: 'var(--text-soft)', marginBottom: 10 }}>
          Opties tellen niet mee in het totaal; de klant ziet ze wel.
        </div>
        <UitgangspuntenOptiesEditor
          initialItems={uoItems}
          btwPct={btwPct}
          disabled={vergrendeld}
          onChange={setUoItems}
        />
      </details>

      <details className="zk zk-meer" style={{ marginBottom: 12 }} open={batterijGevuld}>
        <summary>Thuisbatterij{batterijGevuld && <small style={{ fontWeight: 500, color: 'var(--text-soft)', marginLeft: 'auto' }}>uitgewerkt</small>}</summary>
        <ThuisbatterijEditor
          key={`batterij-${versie}`}
          begin={batterijBegin}
          regels={regels}
          kortingBedrag={kortingPct}
          btwPct={btwPct}
          offerteId={offerteId}
          disabled={vergrendeld || vervangen}
          onChange={batterijGewijzigd}
          onStandaard={standaardToepassen}
        />
      </details>

      <details className="zk zk-meer" style={{ marginBottom: 12 }} open={waItems.length > 0}>
        <summary>Werkafspraken{waItems.length > 0 && <small style={{ fontWeight: 500, color: 'var(--text-soft)', marginLeft: 'auto' }}>{waItems.length}</small>}</summary>
        <div style={{ fontSize: '.76rem', color: 'var(--text-soft)', marginBottom: 10 }}>
          Wat doet Ozvolt, wat doet de klant?
        </div>
        <WerkafsprakenEditor
          initialItems={waItems}
          initialBijlagen={bijlagen}
          offerteId={offerteId}
          showBijlagen={false}
          onChange={(items, bijen) => { setWaItems(items); setBijlagen(bijen) }}
        />
      </details>

      <div style={{ display: 'flex', gap: 10 }}>
        <button type="submit" className="btn btn-primary" disabled={saving || (!!regelFout && !vergrendeld)} title={regelFout ?? undefined}>
          <Icon name="check" size={18} />
          {saving ? 'Opslaan…' : 'Offerte opslaan'}
        </button>
        <button type="button" className="btn btn-ghost" disabled={saving} onClick={handlePdf}>
          <Icon name="download" size={18} />
          {saving ? 'Opslaan…' : 'PDF'}
        </button>
      </div>
    </form>
  )
}
