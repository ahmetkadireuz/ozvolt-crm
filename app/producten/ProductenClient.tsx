'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import BedragInput from '@/components/BedragInput'
import { bedragInvoerTekst } from '@/lib/bedrag'
import Icon from '@/components/Icon'
import { PRODUCT_CATEGORIEEN, type Product } from '@/lib/producten-shared'
import { SPEC_VELDEN } from '@/lib/thuisbatterij'
import FotoKiezer, { type FotoWaarde } from '@/components/FotoKiezer'

function euro(n: number | null | undefined) {
  if (n === null || n === undefined) return null
  return new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' }).format(n)
}
const kwhTekst = (n: number | null) => (n === null ? null : `${String(n).replace('.', ',')} kWh`)

type FormState = {
  categorie: string; merk: string; model: string; variant: string; omschrijving: string
  capaciteit_kwh: string; omvormer_geintegreerd: '' | 'ja' | 'nee'; leverancier: string
  inkoopprijs_ex: string; verkoopprijs_ex: string; btw_pct: string; garantie_jaren: string
  actief: boolean; notities_intern: string
  specs: Record<string, string>; datasheet_bron: string; foto: FotoWaarde | null
}

const LEEG: FormState = {
  categorie: 'thuisbatterij', merk: '', model: '', variant: '', omschrijving: '',
  capaciteit_kwh: '', omvormer_geintegreerd: '', leverancier: '', inkoopprijs_ex: '', verkoopprijs_ex: '',
  btw_pct: '21', garantie_jaren: '', actief: true, notities_intern: '',
  specs: {}, datasheet_bron: '', foto: null,
}

const str = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(v).replace('.', ','))

function naarForm(p: Product): FormState {
  return {
    categorie: p.categorie, merk: p.merk, model: p.model, variant: p.variant ?? '', omschrijving: p.omschrijving ?? '',
    capaciteit_kwh: str(p.capaciteit_kwh),
    omvormer_geintegreerd: p.omvormer_geintegreerd === true ? 'ja' : p.omvormer_geintegreerd === false ? 'nee' : '',
    leverancier: p.leverancier ?? '', inkoopprijs_ex: bedragInvoerTekst(p.inkoopprijs_ex), verkoopprijs_ex: bedragInvoerTekst(p.verkoopprijs_ex),
    btw_pct: String(p.btw_pct ?? 21), garantie_jaren: str(p.garantie_jaren), actief: p.actief, notities_intern: p.notities_intern ?? '',
    specs: { ...(p.specs ?? {}) }, datasheet_bron: p.datasheet_bron ?? '',
    foto: p.foto_url ? { url: p.foto_url, alt: p.foto_alt ?? '' } : null,
  }
}

const margeKleur = (pct: number | null | undefined) =>
  pct === null || pct === undefined ? 'var(--text-soft)' : pct >= 25 ? '#16a34a' : pct >= 12 ? '#f59e0b' : '#dc2626'

function PrijsInvullen() {
  return (
    <span style={{ fontSize: '.7rem', fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: 'var(--tint-red-bg)', color: 'var(--tint-red)', whiteSpace: 'nowrap' }}>
      prijs invullen
    </span>
  )
}

export default function ProductenClient({ producten, eigenaar, alleenLezen = false }: { producten: Product[]; eigenaar: boolean; alleenLezen?: boolean }) {
  // eigenaar = inkoop/marge zien; magBewerken = ook wijzigen (meekijk ziet marges, maar wijzigt niets)
  const magBewerken = eigenaar && !alleenLezen
  const [lijst, setLijst] = useState<Product[]>(producten)
  const [categorie, setCategorie] = useState<string>('alle')
  const [zoek, setZoek] = useState('')
  const [toonInactief, setToonInactief] = useState(false)
  const [bewerkId, setBewerkId] = useState<number | 'nieuw' | null>(null)
  const [form, setForm] = useState<FormState>(LEEG)
  const [fout, setFout] = useState('')
  const [bezig, setBezig] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)

  // Het formulier staat bovenaan de lijst: na aantikken van een product onderaan het formulier in beeld brengen
  useEffect(() => {
    if (bewerkId === null) return
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    formRef.current?.querySelector<HTMLElement>('input, select, textarea')?.focus({ preventScroll: true })
  }, [bewerkId])

  const gefilterd = useMemo(() => {
    const z = zoek.trim().toLowerCase()
    return lijst.filter(p =>
      (categorie === 'alle' || p.categorie === categorie) &&
      (toonInactief || p.actief) &&
      (!z || [p.merk, p.model, p.variant, p.omschrijving].some(v => (v ?? '').toLowerCase().includes(z))))
  }, [lijst, categorie, zoek, toonInactief])

  const perCategorie = PRODUCT_CATEGORIEEN
    .map(c => ({ ...c, items: gefilterd.filter(p => p.categorie === c.waarde) }))
    .filter(c => c.items.length > 0)

  const zonderPrijs = lijst.filter(p => p.actief && (p.verkoopprijs_ex === null || (eigenaar && p.inkoopprijs_ex === null))).length

  function openNieuw() {
    setForm({ ...LEEG, categorie: categorie !== 'alle' ? categorie : 'thuisbatterij' })
    setBewerkId('nieuw'); setFout('')
  }
  function openBewerk(p: Product) {
    setForm(naarForm(p)); setBewerkId(p.id); setFout('')
  }
  const zet = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm(f => ({ ...f, [k]: v }))

  async function opslaan(e: React.FormEvent) {
    e.preventDefault()
    setBezig(true); setFout('')
    try {
      const nieuw = bewerkId === 'nieuw'
      const res = await fetch(nieuw ? '/api/producten' : `/api/producten/${bewerkId}`, {
        method: nieuw ? 'POST' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, foto: undefined, foto_url: form.foto?.url ?? null, foto_alt: form.foto?.alt ?? null }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) { setFout(data.error ?? 'Opslaan mislukt'); return }
      const p: Product = data.product
      setLijst(l => (nieuw ? [...l, p] : l.map(x => (x.id === p.id ? p : x))))
      setBewerkId(null)
    } finally { setBezig(false) }
  }

  async function zetActief(p: Product, actief: boolean) {
    const res = await fetch(`/api/producten/${p.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actief }),
    })
    const data = await res.json().catch(() => ({}))
    if (res.ok) setLijst(l => l.map(x => (x.id === p.id ? data.product : x)))
    else alert(data.error ?? 'Wijzigen mislukt')
  }

  async function verwijder(p: Product) {
    if (!confirm(`${p.merk} ${p.model} definitief verwijderen?`)) return
    const res = await fetch(`/api/producten/${p.id}`, { method: 'DELETE' })
    const data = await res.json().catch(() => ({}))
    if (res.ok) { setLijst(l => l.filter(x => x.id !== p.id)); setBewerkId(null) }
    else alert(data.error ?? 'Verwijderen mislukt')
  }

  const formulier = bewerkId !== null && (
    <form ref={formRef} onSubmit={opslaan} className="card" style={{ marginBottom: 20, scrollMarginTop: 80 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, gap: 10 }}>
        <h2 style={{ margin: 0, fontSize: '1rem', color: 'var(--text)' }}>{bewerkId === 'nieuw' ? 'Nieuw product' : 'Product bewerken'}</h2>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setBewerkId(null)} aria-label="Sluiten"><Icon name="x" size={16} /></button>
      </div>
      {fout && <div className="alert alert-err">{fout}</div>}
      <div className="pr-form-grid">
        <div className="form-group">
          <label className="form-label">Categorie</label>
          <select className="form-ctrl" value={form.categorie} onChange={e => zet('categorie', e.target.value)}>
            {PRODUCT_CATEGORIEEN.map(c => <option key={c.waarde} value={c.waarde}>{c.label}</option>)}
          </select>
        </div>
        <div className="form-group">
          <label className="form-label">Merk</label>
          <input className="form-ctrl" value={form.merk} onChange={e => zet('merk', e.target.value)} placeholder="bv. FoxESS" />
        </div>
        <div className="form-group">
          <label className="form-label">Model / naam *</label>
          <input className="form-ctrl" required value={form.model} onChange={e => zet('model', e.target.value)} />
        </div>
        <div className="form-group">
          <label className="form-label">Variant</label>
          <input className="form-ctrl" value={form.variant} onChange={e => zet('variant', e.target.value)} placeholder="bv. 1-fase of 3-fase" />
        </div>
        <div className="form-group">
          <label className="form-label">Capaciteit (kWh)</label>
          <input className="form-ctrl" inputMode="decimal" value={form.capaciteit_kwh} onChange={e => zet('capaciteit_kwh', e.target.value)} />
        </div>
        <div className="form-group">
          <label className="form-label">Omvormer geïntegreerd</label>
          <select className="form-ctrl" value={form.omvormer_geintegreerd} onChange={e => zet('omvormer_geintegreerd', e.target.value as FormState['omvormer_geintegreerd'])}>
            <option value="">Onbekend</option><option value="ja">Ja</option><option value="nee">Nee</option>
          </select>
        </div>
        {eigenaar && (
          <div className="form-group">
            <label className="form-label">Inkoopprijs ex btw (€)</label>
            <BedragInput naam="Inkoopprijs" value={form.inkoopprijs_ex} onChange={t => zet('inkoopprijs_ex', t)} />
          </div>
        )}
        <div className="form-group">
          <label className="form-label">Verkoopprijs ex btw (€)</label>
          <BedragInput naam="Verkoopprijs" value={form.verkoopprijs_ex} onChange={t => zet('verkoopprijs_ex', t)} />
        </div>
        <div className="form-group">
          <label className="form-label">Btw</label>
          <select className="form-ctrl" value={form.btw_pct} onChange={e => zet('btw_pct', e.target.value)}>
            <option value="0">0%</option><option value="9">9%</option><option value="21">21%</option>
          </select>
        </div>
        <div className="form-group">
          <label className="form-label">Garantie (jaren)</label>
          <input className="form-ctrl" inputMode="numeric" value={form.garantie_jaren} onChange={e => zet('garantie_jaren', e.target.value)} />
        </div>
        {eigenaar && (
          <div className="form-group">
            <label className="form-label">Leverancier</label>
            <input className="form-ctrl" value={form.leverancier} onChange={e => zet('leverancier', e.target.value)} />
          </div>
        )}
      </div>
      <div className="form-group">
        <label className="form-label">Omschrijving op de offerte</label>
        <textarea className="form-ctrl" rows={2} value={form.omschrijving} onChange={e => zet('omschrijving', e.target.value)}
          placeholder="Deze tekst komt op de offerteregel" style={{ fontFamily: 'inherit', resize: 'vertical' }} />
      </div>
      {(form.categorie === 'thuisbatterij' || form.categorie === 'omvormer' || form.categorie === 'laadpaal') && (
        <details className="mini-meer" open={Object.keys(form.specs).length > 0 || !!form.foto} style={{ marginBottom: 16 }}>
          <summary>Specificaties en productfoto voor de offertepagina</summary>
          <div style={{ fontSize: '.76rem', color: 'var(--text-soft)', margin: '6px 0 10px' }}>
            Alleen overnemen uit de officiële datasheet van de fabrikant. De klant ziet deze gegevens op een {form.categorie === 'laadpaal' ? 'laadpaal' : 'thuisbatterij'}-offerte; een leeg veld komt er niet op.
            {form.categorie === 'thuisbatterij' && ' Capaciteit en garantie staan hierboven; vul de waarden per module in.'}
            {form.categorie === 'laadpaal' && ' Garantie staat hierboven. Met een foto krijgt een offerte met deze laadpaal (via "Product toevoegen") een omslag met de foto en een blok met de specificaties. Een png met transparante achtergrond staat vrijstaand op de omslag; een jpg vult de omslag als foto.'}
          </div>
          <div className="pr-form-grid">
            {SPEC_VELDEN.filter(v => v.voor.includes(form.categorie as any)).map(v => (
              <div className="form-group" key={v.sleutel}>
                <label className="form-label">{v.label}{v.eenheid ? ` (${v.eenheid})` : ''}</label>
                <input className="form-ctrl" value={form.specs[v.sleutel] ?? ''} placeholder={v.hint ?? ''} maxLength={120}
                  onChange={e => setForm(f => ({ ...f, specs: { ...f.specs, [v.sleutel]: e.target.value } }))} />
              </div>
            ))}
          </div>
          <div className="form-group">
            <label className="form-label">Bron van de specificaties</label>
            <input className="form-ctrl" value={form.datasheet_bron} maxLength={200} onChange={e => zet('datasheet_bron', e.target.value)}
              placeholder={form.categorie === 'laadpaal' ? 'bv. Zaptec Go 2 datasheet, 2025' : 'bv. AlphaESS datasheet SMILE-G3, versie 1.2, 2025'} />
          </div>
          <FotoKiezer
            waarde={form.foto}
            onChange={f => zet('foto', f)}
            endpoint="/api/fotos"
            extra={{ map: 'producten' }}
            label="Productfoto"
            uitleg="Officieel beeldmateriaal van de fabrikant, vrijstaand op een lichte of transparante achtergrond."
            maxZijde={1600}
            contain
          />
        </details>
      )}
      {eigenaar && (
        <div className="form-group">
          <label className="form-label">Interne notities <span style={{ fontWeight: 400, color: 'var(--text-soft)' }}>· alleen voor jou, nooit voor de klant</span></label>
          <textarea className="form-ctrl" rows={2} value={form.notities_intern} onChange={e => zet('notities_intern', e.target.value)}
            style={{ fontFamily: 'inherit', resize: 'vertical' }} />
        </div>
      )}
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '.84rem', marginBottom: 16, cursor: 'pointer' }}>
        <input type="checkbox" checked={form.actief} onChange={e => zet('actief', e.target.checked)} style={{ width: 18, height: 18 }} />
        Actief (te kiezen in offertes)
      </label>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'space-between' }}>
        <button type="submit" className="btn btn-primary" disabled={bezig}>{bezig ? 'Opslaan…' : 'Opslaan'}</button>
        {typeof bewerkId === 'number' && (() => {
          const p = lijst.find(x => x.id === bewerkId)
          if (!p) return null
          return p.in_offerte
            ? <span style={{ fontSize: '.76rem', color: 'var(--text-soft)', alignSelf: 'center' }}>Staat in een offerte — deactiveren in plaats van verwijderen</span>
            : <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => verwijder(p)}><Icon name="trash" size={15} /> Verwijderen</button>
        })()}
      </div>
    </form>
  )

  return (
    <div>
      <style>{`
        .pr-form-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 0 14px; }
        .pr-tabel td, .pr-tabel th { white-space: nowrap; }
        .pr-tabel td.pr-naam { white-space: normal; min-width: 180px; }
        .pr-inactief td { opacity: .55; }
        .pr-kaarten { display: none; }
        @media (max-width: 760px) {
          .pr-tabel-wrap { display: none; }
          .pr-kaarten { display: flex; flex-direction: column; gap: 8px; }
        }
      `}</style>

      <div className="topbar">
        <div>
          <h1 className="page-title">Producten &amp; prijzen</h1>
          <div style={{ color: 'var(--text-soft)', fontSize: '.8rem', marginTop: 2 }}>
            {eigenaar ? 'Inkoopprijs, leverancier en marge zijn alleen voor jou; de klant ziet alleen omschrijving en verkoopprijs.' : 'Productlijst voor offertes.'}
          </div>
        </div>
        {magBewerken && (
          <button className="btn btn-primary" onClick={openNieuw}><Icon name="plus" size={16} /> Product</button>
        )}
      </div>

      {zonderPrijs > 0 && (
        <div className="alert alert-warn">
          {zonderPrijs} {zonderPrijs === 1 ? 'actief product heeft' : 'actieve producten hebben'} nog geen volledige prijs — zie <strong>prijs invullen</strong> hieronder.
        </div>
      )}

      {formulier}

      <div className="toolbar">
        <div className="filter-tabs">
          <button type="button" className={`filter-tab${categorie === 'alle' ? ' active' : ''}`} onClick={() => setCategorie('alle')}>Alle</button>
          {PRODUCT_CATEGORIEEN.map(c => (
            <button key={c.waarde} type="button" className={`filter-tab${categorie === c.waarde ? ' active' : ''}`} onClick={() => setCategorie(c.waarde)}>
              {c.label}
            </button>
          ))}
        </div>
        <div style={{ position: 'relative', flex: '1 1 200px', maxWidth: 320 }}>
          <span style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-soft)', pointerEvents: 'none', display: 'flex' }}><Icon name="search" size={15} /></span>
          <input className="form-ctrl" placeholder="Zoek op merk of model" value={zoek} onChange={e => setZoek(e.target.value)} style={{ paddingLeft: 32 }} />
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '.78rem', color: 'var(--text-mute)', cursor: 'pointer' }}>
          <input type="checkbox" checked={toonInactief} onChange={e => setToonInactief(e.target.checked)} /> Toon inactief
        </label>
      </div>

      {perCategorie.length === 0 && (
        <div className="card" style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-soft)' }}>Geen producten gevonden.</div>
      )}

      {perCategorie.map(c => (
        <div key={c.waarde} style={{ marginBottom: 22 }}>
          <h2 style={{ fontSize: '.95rem', fontWeight: 700, color: 'var(--text)', margin: '0 0 8px' }}>
            {c.label} <span style={{ fontWeight: 400, color: 'var(--text-soft)' }}>({c.items.length})</span>
          </h2>

          {/* Desktop: tabel */}
          <div className="card pr-tabel-wrap" style={{ padding: 0 }}>
            <div className="table-wrap" style={{ overflowX: 'auto' }}>
              <table className="data-table pr-tabel">
                <thead>
                  <tr>
                    <th>Merk</th><th>Model</th><th>Variant</th><th style={{ textAlign: 'right' }}>kWh</th>
                    {eigenaar && <th style={{ textAlign: 'right' }}>Inkoop</th>}
                    <th style={{ textAlign: 'right' }}>Verkoop</th>
                    {eigenaar && <th style={{ textAlign: 'right' }}>Marge €</th>}
                    {eigenaar && <th style={{ textAlign: 'right' }}>Marge %</th>}
                    <th style={{ textAlign: 'center' }}>Actief</th>
                  </tr>
                </thead>
                <tbody>
                  {c.items.map(p => (
                    <tr key={p.id} className={p.actief ? '' : 'pr-inactief'} onClick={() => magBewerken && openBewerk(p)} style={{ cursor: magBewerken ? 'pointer' : 'default' }}>
                      <td style={{ fontWeight: 600 }}>{p.merk || '—'}</td>
                      <td className="pr-naam">{p.model}</td>
                      <td>{p.variant ?? '—'}</td>
                      <td style={{ textAlign: 'right' }}>{p.capaciteit_kwh !== null ? String(p.capaciteit_kwh).replace('.', ',') : '—'}</td>
                      {eigenaar && <td style={{ textAlign: 'right' }}>{euro(p.inkoopprijs_ex) ?? <PrijsInvullen />}</td>}
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{euro(p.verkoopprijs_ex) ?? <PrijsInvullen />}</td>
                      {eigenaar && <td style={{ textAlign: 'right', color: margeKleur(p.marge_pct) }}>{euro(p.marge_ex) ?? '—'}</td>}
                      {eigenaar && <td style={{ textAlign: 'right', color: margeKleur(p.marge_pct), fontWeight: 700 }}>{p.marge_pct !== null && p.marge_pct !== undefined ? `${String(p.marge_pct).replace('.', ',')}%` : '—'}</td>}
                      <td style={{ textAlign: 'center' }} onClick={e => e.stopPropagation()}>
                        <input type="checkbox" checked={p.actief} disabled={!magBewerken} onChange={e => zetActief(p, e.target.checked)}
                          aria-label={`${p.merk} ${p.model} actief`} style={{ width: 18, height: 18, cursor: magBewerken ? 'pointer' : 'default' }} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Telefoon: kaartjes */}
          <div className="pr-kaarten">
            {c.items.map(p => (
              <div key={p.id} className="card card-tight" onClick={() => magBewerken && openBewerk(p)}
                style={{ opacity: p.actief ? 1 : .6, cursor: magBewerken ? 'pointer' : 'default' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, color: 'var(--text)' }}>{[p.merk, p.model].filter(Boolean).join(' ')}</div>
                    <div style={{ fontSize: '.76rem', color: 'var(--text-soft)' }}>
                      {[p.variant, kwhTekst(p.capaciteit_kwh), p.actief ? null : 'inactief'].filter(Boolean).join(' · ') || '—'}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontWeight: 800 }}>{euro(p.verkoopprijs_ex) ?? <PrijsInvullen />}</div>
                    {eigenaar && (
                      <div style={{ fontSize: '.74rem', color: 'var(--text-soft)' }}>
                        inkoop {euro(p.inkoopprijs_ex) ?? '—'}
                        {p.marge_pct !== null && p.marge_pct !== undefined && <span style={{ color: margeKleur(p.marge_pct), fontWeight: 700 }}> · {String(p.marge_pct).replace('.', ',')}%</span>}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
