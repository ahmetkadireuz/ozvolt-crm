'use client'

import { useState } from 'react'
import type { RegelItem } from '@/lib/utils'
import { berekenTotalen, formatEuro } from '@/lib/utils'
import { margeOverRegels, type Product } from '@/lib/producten-shared'
import Icon from '@/components/Icon'

interface Props {
  initialRegels?: RegelItem[]
  kortingBedrag?: number
  btwPct?: number
  onChange?: (regels: RegelItem[], korting: number, btw: number) => void
  /** Knop "Product toevoegen" (offertes): kiest uit actieve producten van /producten */
  productKiezer?: boolean
  /** Regel "Inkoop / marge" over de productregels (alleen eigenaar) */
  toonMarge?: boolean
  /** Vergrendeld (bijv. getekende offerte): volgorde kan niet worden aangepast */
  vergrendeld?: boolean
}

const productNaam = (p: Product) => [p.merk, p.model, p.variant].filter(Boolean).join(' ')

export default function RegelEditor({ initialRegels = [], kortingBedrag = 0, btwPct = 21, onChange, productKiezer = false, toonMarge = false, vergrendeld = false }: Props) {
  const [regels, setRegels] = useState<RegelItem[]>(
    initialRegels.length > 0 ? initialRegels : [{ omschrijving: '', beschrijving: '', aantal: 1, prijs: 0, btw: 21 }]
  )
  const [korting, setKorting] = useState(kortingBedrag)
  // Toelichting per regel alleen tonen als die gevuld is of als je erop klikt
  const [toelichtingOpen, setToelichtingOpen] = useState<Set<number>>(new Set())
  const [btw, setBtw] = useState(btwPct)
  // Prijs als string bewaren zodat invoer niet vastloopt op leading zero
  const [prijsInput, setPrijsInput] = useState<string[]>(
    (initialRegels.length > 0 ? initialRegels : [{ prijs: 0 }]).map(r => String(r.prijs === 0 ? '' : r.prijs))
  )

  function updatePrijsStr(index: number, raw: string) {
    const newPrijsInputs = prijsInput.map((v, i) => i === index ? raw : v)
    setPrijsInput(newPrijsInputs)
    const parsed = parseFloat(raw.replace(',', '.')) || 0
    const updated = regels.map((r, i) => i === index ? { ...r, prijs: parsed } : r)
    setRegels(updated)
    onChange?.(updated, korting, btw)
  }

  function update(index: number, field: keyof RegelItem, value: string | number) {
    const updated = regels.map((r, i) => {
      if (i !== index) return r
      if (field === 'omschrijving' || field === 'beschrijving') return { ...r, [field]: value as string }
      return { ...r, [field]: Number(value) }
    })
    setRegels(updated)
    onChange?.(updated, korting, btw)
  }

  function addRegel() {
    const updated = [...regels, { omschrijving: '', beschrijving: '', aantal: 1, prijs: 0, btw: 21 }]
    setRegels(updated)
    setPrijsInput([...prijsInput, ''])
    onChange?.(updated, korting, btw)
  }

  // ── Product toevoegen ──
  const [kiezerOpen, setKiezerOpen] = useState(false)
  const [producten, setProducten] = useState<Product[] | null>(null)
  const [productZoek, setProductZoek] = useState('')
  const [productFout, setProductFout] = useState('')

  async function openKiezer() {
    setKiezerOpen(o => !o)
    if (producten !== null) return
    setProductFout('')
    try {
      const res = await fetch('/api/producten?actief=1', { cache: 'no-store' })
      const data = await res.json()
      if (!res.ok) throw new Error(data?.error ?? 'Laden mislukt')
      setProducten(data.producten ?? [])
    } catch (e: any) {
      setProductFout(e?.message ?? 'Producten laden mislukt')
    }
  }

  function kiesProduct(p: Product) {
    const regel: RegelItem = {
      omschrijving: (p.omschrijving ?? '').trim() || productNaam(p),
      beschrijving: '',
      aantal: 1,
      prijs: p.verkoopprijs_ex ?? 0,
      btw: p.btw_pct ?? 21,
      product_id: p.id,
      ...(typeof p.inkoopprijs_ex === 'number' ? { inkoop_ex: p.inkoopprijs_ex } : {}),
    }
    // Eén lege startregel vervangen in plaats van eronder zetten
    const leegStart = regels.length === 1 && !regels[0].omschrijving.trim() && !regels[0].prijs
    const updated = leegStart ? [regel] : [...regels, regel]
    const prijsStr = regel.prijs ? String(regel.prijs) : ''
    setRegels(updated)
    setPrijsInput(leegStart ? [prijsStr] : [...prijsInput, prijsStr])
    onChange?.(updated, korting, btw)
    setKiezerOpen(false)
    setProductZoek('')
  }

  const zoekterm = productZoek.trim().toLowerCase()
  const productKeuzes = (producten ?? []).filter(p =>
    !zoekterm || [p.merk, p.model, p.variant, p.omschrijving].some(v => (v ?? '').toLowerCase().includes(zoekterm)))

  function removeRegel(index: number) {
    if (regels.length === 1) return
    setToelichtingOpen(new Set())
    const updated = regels.filter((_, i) => i !== index)
    setRegels(updated)
    setPrijsInput(prijsInput.filter((_, i) => i !== index))
    onChange?.(updated, korting, btw)
  }

  // Regel omhoog (-1) of omlaag (+1) verplaatsen: wisselt met de buurregel, inclusief prijs-invoer en open toelichting
  function moveRegel(index: number, richting: -1 | 1) {
    if (vergrendeld) return
    const doel = index + richting
    if (doel < 0 || doel >= regels.length) return
    const wissel = <T,>(lijst: T[]) => {
      const kopie = [...lijst]
      ;[kopie[index], kopie[doel]] = [kopie[doel], kopie[index]]
      return kopie
    }
    const updated = wissel(regels)
    setRegels(updated)
    setPrijsInput(wissel(prijsInput))
    setToelichtingOpen(prev => {
      const next = new Set(prev)
      next.delete(index); next.delete(doel)
      if (prev.has(index)) next.add(doel)
      if (prev.has(doel)) next.add(index)
      return next
    })
    onChange?.(updated, korting, btw)
  }

  const totalen = berekenTotalen(regels, korting, btw)
  const marge = toonMarge ? margeOverRegels(regels) : null

  return (
    <div>
      <input type="hidden" name="regels_json" value={JSON.stringify(regels)} />
      <input type="hidden" name="korting_pct" value={korting} />
      <input type="hidden" name="btw_pct" value={btw} />

      {/* Header */}
      <div className="regel-kop">
        <span style={{ fontSize: '.7rem', fontWeight: 700, color: 'var(--text-soft)', textTransform: 'uppercase', letterSpacing: '.06em' }}>Omschrijving</span>
        <span style={{ fontSize: '.7rem', fontWeight: 700, color: 'var(--text-soft)', textTransform: 'uppercase', textAlign: 'right' }}>Aantal</span>
        <span style={{ fontSize: '.7rem', fontWeight: 700, color: 'var(--text-soft)', textTransform: 'uppercase', textAlign: 'right' }}>Prijs (ex)</span>
        <span style={{ fontSize: '.7rem', fontWeight: 700, color: 'var(--text-soft)', textTransform: 'uppercase', textAlign: 'center' }}>BTW%</span>
        <span />
      </div>

      {regels.map((regel, i) => (
        <div key={i} style={{ marginBottom: 8, background: 'var(--surface-mute)', border: '1px solid var(--line)', borderRadius: 10, padding: '8px 10px' }}>
          {/* Rij 1: omschrijving + aantal + prijs + btw + delete */}
          <div className="regel-grid">
            <input
              className="form-ctrl regel-oms"
              placeholder="Omschrijving (bijv. Montagekosten)"
              value={regel.omschrijving}
              onChange={e => update(i, 'omschrijving', e.target.value)}
              style={{ padding: '7px 10px', fontWeight: 600 }}
            />
            <label className="regel-veld regel-aantal">
              <span className="regel-mini">Aantal</span>
              <input
                className="form-ctrl"
                type="number" min="0.1" step="0.1"
                value={regel.aantal}
                onChange={e => update(i, 'aantal', e.target.value)}
                onFocus={e => e.target.select()}
                style={{ padding: '7px 8px', textAlign: 'right' }}
              />
            </label>
            <label className="regel-veld regel-prijs">
              <span className="regel-mini">Prijs (ex)</span>
              <input
                className="form-ctrl"
                type="text"
                inputMode="decimal"
                placeholder="0,00"
                value={prijsInput[i] ?? ''}
                onChange={e => updatePrijsStr(i, e.target.value)}
                onFocus={e => e.target.select()}
                style={{ padding: '7px 8px', textAlign: 'right' }}
              />
            </label>
            <label className="regel-veld regel-btw">
              <span className="regel-mini">Btw</span>
              <select
                className="form-ctrl"
                value={regel.btw}
                onChange={e => update(i, 'btw', e.target.value)}
                style={{ padding: '7px 6px' }}
              >
                <option value={0}>0%</option>
                <option value={9}>9%</option>
                <option value={21}>21%</option>
              </select>
            </label>
            <div className="regel-del" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0 }}>
            {regels.length > 1 && !vergrendeld && (
              <button
                type="button"
                onClick={() => moveRegel(i, -1)}
                disabled={i === 0}
                aria-label="Regel omhoog"
                title="Regel omhoog"
                style={{ background: 'none', border: 'none', cursor: i === 0 ? 'not-allowed' : 'pointer', color: 'var(--text-soft)', padding: '0 4px', lineHeight: 1, fontSize: '.7rem', opacity: i === 0 ? .3 : 1 }}
              >▲</button>
            )}
            <button
              type="button"
              onClick={() => removeRegel(i)}
              disabled={regels.length === 1}
              style={{ background: 'none', border: 'none', cursor: regels.length === 1 ? 'not-allowed' : 'pointer', color: '#dc2626', padding: '4px', opacity: regels.length === 1 ? .3 : 1 }}
              title="Verwijder regel"
            >
              <Icon name="trash" size={18} />
            </button>
            {regels.length > 1 && !vergrendeld && (
              <button
                type="button"
                onClick={() => moveRegel(i, 1)}
                disabled={i === regels.length - 1}
                aria-label="Regel omlaag"
                title="Regel omlaag"
                style={{ background: 'none', border: 'none', cursor: i === regels.length - 1 ? 'not-allowed' : 'pointer', color: 'var(--text-soft)', padding: '0 4px', lineHeight: 1, fontSize: '.7rem', opacity: i === regels.length - 1 ? .3 : 1 }}
              >▼</button>
            )}
            </div>
          </div>

          {/* Rij 2: extra beschrijving — alleen als gevuld of aangeklikt (Shift+Enter voor nieuwe regel) */}
          {(regel.beschrijving || toelichtingOpen.has(i)) ? (
          <div style={{ marginTop: 6 }}>
            <textarea
              className="form-ctrl"
              placeholder="Extra omschrijving / toelichting — Shift+Enter voor nieuwe regel"
              value={regel.beschrijving ?? ''}
              onChange={e => update(i, 'beschrijving', e.target.value)}
              onInput={e => {
                const el = e.currentTarget
                el.style.height = 'auto'
                el.style.height = el.scrollHeight + 'px'
              }}
              ref={el => {
                if (el) {
                  el.style.height = 'auto'
                  el.style.height = el.scrollHeight + 'px'
                }
              }}
              rows={1}
              style={{ minHeight: 36, padding: '6px 10px', fontSize: '.8rem', color: 'var(--text-2)', background: 'var(--surface)', borderStyle: 'dashed', fontStyle: 'italic', resize: 'none', overflow: 'hidden', lineHeight: 1.5, width: '100%', boxSizing: 'border-box', fontFamily: 'inherit' }}
            />
          </div>
          ) : (
            <button type="button" onClick={() => setToelichtingOpen(prev => new Set(prev).add(i))}
              style={{ background: 'none', border: 'none', padding: '4px 0 0', fontFamily: 'inherit', fontSize: '.74rem', fontWeight: 600, color: 'var(--accent)', cursor: 'pointer' }}>
              + toelichting
            </button>
          )}

          {regel.product_id != null && (
            <div style={{ fontSize: '.7rem', color: 'var(--text-soft)', marginTop: 4 }}>
              <span style={{ fontWeight: 700, padding: '1px 7px', borderRadius: 999, background: 'var(--tint-blue-bg)', color: 'var(--tint-blue)' }}>product</span>
              {toonMarge && typeof regel.inkoop_ex === 'number' && <> · inkoop {formatEuro(regel.inkoop_ex)} p/st.</>}
            </div>
          )}

          {/* Regelsubtotaal */}
          {regel.prijs > 0 && (
            <div style={{ textAlign: 'right', fontSize: '.75rem', color: 'var(--text-soft)', marginTop: 4 }}>
              {regel.aantal} × {formatEuro(regel.prijs)} = <strong style={{ color: 'var(--text)' }}>{formatEuro(regel.aantal * regel.prijs)}</strong>
            </div>
          )}
        </div>
      ))}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: kiezerOpen ? 10 : 20 }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={addRegel}>
          <Icon name="plus" size={16} />
          Regel toevoegen
        </button>
        {productKiezer && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={openKiezer} aria-expanded={kiezerOpen}>
            <Icon name="cart" size={16} />
            Product toevoegen
          </button>
        )}
      </div>

      {productKiezer && kiezerOpen && (
        <div style={{ marginBottom: 20, border: '1px solid var(--line)', borderRadius: 10, background: 'var(--surface)', padding: 10 }}>
          <input
            className="form-ctrl"
            placeholder="Zoek op merk of model"
            value={productZoek}
            onChange={e => setProductZoek(e.target.value)}
            autoFocus
            style={{ marginBottom: 8 }}
          />
          {productFout && <div style={{ color: '#dc2626', fontSize: '.8rem' }}>{productFout}</div>}
          {producten === null && !productFout && <div style={{ color: 'var(--text-soft)', fontSize: '.8rem' }}>Producten laden…</div>}
          {producten !== null && productKeuzes.length === 0 && (
            <div style={{ color: 'var(--text-soft)', fontSize: '.8rem' }}>Geen actieve producten gevonden. Beheer de lijst via <a href="/producten" style={{ color: 'inherit', fontWeight: 600 }}>Producten &amp; prijzen</a>.</div>
          )}
          <div style={{ maxHeight: 280, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
            {productKeuzes.map(p => (
              <button
                key={p.id}
                type="button"
                onClick={() => kiesProduct(p)}
                style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', textAlign: 'left', padding: '9px 10px', minHeight: 44, borderRadius: 8, border: '1px solid var(--line)', background: 'var(--surface-mute)', cursor: 'pointer', fontFamily: 'inherit', color: 'var(--text)' }}
              >
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', fontWeight: 600, fontSize: '.84rem' }}>{productNaam(p)}</span>
                  {p.capaciteit_kwh !== null && <span style={{ fontSize: '.72rem', color: 'var(--text-soft)' }}>{String(p.capaciteit_kwh).replace('.', ',')} kWh</span>}
                </span>
                <span style={{ fontSize: '.8rem', fontWeight: 700, whiteSpace: 'nowrap', color: p.verkoopprijs_ex === null ? '#dc2626' : 'var(--text)' }}>
                  {p.verkoopprijs_ex === null ? 'prijs invullen' : formatEuro(p.verkoopprijs_ex)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Korting (€) + BTW */}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div className="form-group" style={{ margin: 0 }}>
          <label className="form-label">Korting (€)</label>
          <div style={{ position: 'relative' }}>
            <span style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-soft)', fontSize: '.88rem', pointerEvents: 'none' }}>€</span>
            <input
              className="form-ctrl"
              type="text"
              inputMode="decimal"
              placeholder="0,00"
              value={korting === 0 ? '' : String(korting)}
              onChange={e => {
                const v = parseFloat(e.target.value.replace(',', '.')) || 0
                setKorting(v)
                onChange?.(regels, v, btw)
              }}
              onFocus={e => e.target.select()}
              style={{ width: 110, paddingLeft: 24 }}
            />
          </div>
        </div>
        <div className="form-group" style={{ margin: 0 }}>
          <label className="form-label">BTW %</label>
          <select
            className="form-ctrl"
            value={btw}
            onChange={e => { const v = Number(e.target.value); setBtw(v); onChange?.(regels, korting, v) }}
            style={{ width: 90 }}
          >
            <option value={0}>0%</option>
            <option value={9}>9%</option>
            <option value={21}>21%</option>
          </select>
        </div>
      </div>

      {/* Totalen */}
      <div className="totalen-box" style={{ marginTop: 16 }}>
        <div className="totalen-row">
          <span>Subtotaal (ex BTW)</span>
          <span>{formatEuro(totalen.subtotaal)}</span>
        </div>
        {totalen.korting > 0 && (
          <div className="totalen-row" style={{ color: '#16a34a' }}>
            <span>Korting</span>
            <span>− {formatEuro(totalen.korting)}</span>
          </div>
        )}
        <div className="totalen-row">
          <span>BTW ({btw}%)</span>
          <span>{formatEuro(totalen.btw)}</span>
        </div>
        <div className="totalen-row total">
          <span>Totaal incl. BTW</span>
          <span>{formatEuro(totalen.inclBtw)}</span>
        </div>
      </div>

      {marge && (marge.aantalRegels > 0 || marge.zonderInkoop > 0) && (
        <div style={{ marginTop: 10, padding: '10px 14px', borderRadius: 10, border: '1px dashed var(--line)', fontSize: '.8rem', color: 'var(--text-2)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 700 }}>Inkoop / marge <span style={{ fontWeight: 400, color: 'var(--text-soft)' }}>· productregels, ex btw, alleen voor jou</span></span>
            {marge.aantalRegels > 0 && (
              <span>
                {formatEuro(marge.inkoop)} / <strong style={{ color: marge.marge >= 0 ? '#16a34a' : '#dc2626' }}>{formatEuro(marge.marge)}</strong>
                {marge.margePct !== null && <span style={{ color: 'var(--text-soft)' }}> ({String(marge.margePct).replace('.', ',')}%)</span>}
              </span>
            )}
          </div>
          {marge.zonderInkoop > 0 && (
            <div style={{ fontSize: '.72rem', color: 'var(--text-soft)', marginTop: 2 }}>
              {marge.zonderInkoop} productregel{marge.zonderInkoop === 1 ? '' : 's'} zonder inkoopprijs telt niet mee.
            </div>
          )}
        </div>
      )}
    </div>
  )
}
