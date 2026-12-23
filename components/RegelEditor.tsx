'use client'

import { useEffect, useRef, useState } from 'react'
import type { RegelItem } from '@/lib/utils'
import { berekenTotalen, formatEuro } from '@/lib/utils'
import { margeOverRegels, type Product } from '@/lib/producten-shared'
import { isUitSchouwing } from '@/lib/schouwing-offerte'
import Icon from '@/components/Icon'
import BedragInput, { bedragFout } from '@/components/BedragInput'
import { bedragInvoerTekst, rondCenten } from '@/lib/bedrag'
import { Knop, BedragVeld, Invoer, Keuzelijst, Tekstvak, Lijst, Venster, StatusLabel, type LijstKolom } from '@/components/ui'
import s from './RegelEditor.module.css'

interface Props {
  initialRegels?: RegelItem[]
  kortingBedrag?: number
  btwPct?: number
  onChange?: (regels: RegelItem[], korting: number, btw: number) => void
  /** Knop "Product toevoegen" (offertes): kiest uit actieve producten van /producten */
  productKiezer?: boolean
  /** Regel "Inkoop / marge" over de productregels (alleen eigenaar) */
  toonMarge?: boolean
  /** Melding als een prijs of de korting ongeldig is (null = alles in orde); de ouder blokkeert dan opslaan */
  onFout?: (fout: string | null) => void
  /** Kortingsveld tonen (facturen rekenen zonder korting) */
  metKorting?: boolean
  /**
   * 'offerte': bouwstenen-weergave voor de offerte-editor — tabel op laptop, kaarten op telefoon,
   * productkiezer in een Venster, totalen en marge staan in de zijbalk (niet hier).
   * 'standaard': zoals altijd (facturen).
   */
  weergave?: 'standaard' | 'offerte'
  /** Knop "Uit pakket…" (offerte-weergave): de ouder opent het pakketvenster en voegt de regels toe */
  onUitPakket?: () => void
}

const productNaam = (p: Product) => [p.merk, p.model, p.variant].filter(Boolean).join(' ')

export default function RegelEditor({ initialRegels = [], kortingBedrag = 0, btwPct = 21, onChange, productKiezer = false, toonMarge = false, onFout, metKorting = true, weergave = 'standaard', onUitPakket }: Props) {
  const [regels, setRegels] = useState<RegelItem[]>(
    initialRegels.length > 0 ? initialRegels : [{ omschrijving: '', beschrijving: '', aantal: 1, prijs: 0, btw: 21 }]
  )
  const [korting, setKorting] = useState(kortingBedrag)
  const [kortingInput, setKortingInput] = useState(() => Number(kortingBedrag) ? bedragInvoerTekst(Number(kortingBedrag), { kort: true }) : '')
  // Toelichting per regel alleen tonen als die gevuld is of als je erop klikt
  const [toelichtingOpen, setToelichtingOpen] = useState<Set<number>>(new Set())
  const [btw, setBtw] = useState(btwPct)
  // Prijs als tekst bewaren (Nederlandse notatie, zie lib/bedrag.ts); het getal staat in regels[i].prijs
  const [prijsInput, setPrijsInput] = useState<string[]>(
    (initialRegels.length > 0 ? initialRegels : [{ prijs: 0 }]).map(r => Number(r.prijs) ? bedragInvoerTekst(Number(r.prijs), { kort: true }) : '')
  )

  function updatePrijsStr(index: number, raw: string, waarde: number | null) {
    const newPrijsInputs = prijsInput.map((v, i) => i === index ? raw : v)
    setPrijsInput(newPrijsInputs)
    // Ongeldige invoer telt als 0 in de totalen; opslaan wordt geblokkeerd via onFout
    const parsed = waarde === null ? 0 : rondCenten(waarde)
    const updated = regels.map((r, i) => i === index ? { ...r, prijs: parsed } : r)
    setRegels(updated)
    onChange?.(updated, korting, btw)
  }

  function updateKorting(raw: string, waarde: number | null) {
    setKortingInput(raw)
    // Negatief of ongeldig telt niet mee (melding staat onder het veld; opslaan wordt geblokkeerd)
    const v = waarde === null || waarde < 0 ? 0 : rondCenten(waarde)
    setKorting(v)
    onChange?.(regels, v, btw)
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
    if (weergave === 'offerte') {
      setOpenRij(updated.length - 1)
      focusNa.current = updated.length - 1
    }
  }

  // ── Offerte-weergave: welke kaart is open (telefoon) en welke regel krijgt focus ──
  const [openRij, setOpenRij] = useState<number | null>(null)
  const focusNa = useRef<number | null>(null)
  const omsRefs = useRef<(HTMLInputElement | null)[]>([])
  useEffect(() => {
    if (focusNa.current === null) return
    const el = omsRefs.current[focusNa.current]
    focusNa.current = null
    el?.focus()
  })

  // ── Product toevoegen ──
  const [kiezerOpen, setKiezerOpen] = useState(false)
  const [producten, setProducten] = useState<Product[] | null>(null)
  const [productZoek, setProductZoek] = useState('')
  const [productFout, setProductFout] = useState('')

  async function openKiezer() {
    setKiezerOpen(o => weergave === 'offerte' ? true : !o)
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
    const prijsStr = regel.prijs ? bedragInvoerTekst(regel.prijs, { kort: true }) : ''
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
    setOpenRij(null)
    const updated = regels.filter((_, i) => i !== index)
    setRegels(updated)
    setPrijsInput(prijsInput.filter((_, i) => i !== index))
    onChange?.(updated, korting, btw)
  }

  const totalen = berekenTotalen(regels, korting, btw)
  const marge = toonMarge ? margeOverRegels(regels) : null

  // Korting: niet negatief en niet hoger dan het subtotaal (een negatieve korting verhoogde het totaal)
  const kortingFout = !metKorting ? null : bedragFout(kortingInput, { naam: 'Korting', min: 0 })
    ?? (korting > rondCenten(totalen.subtotaal) ? `Korting (${formatEuro(korting)}) is hoger dan het subtotaal (${formatEuro(totalen.subtotaal)})` : null)
  const prijsFouten = prijsInput.map(p => bedragFout(p, { naam: 'Prijs', negatiefToegestaan: true }))
  const eersteFout = prijsFouten.map((f, i) => f ? `Regel ${i + 1}: ${f}` : null).find(Boolean) ?? kortingFout ?? null
  useEffect(() => { onFout?.(eersteFout) }, [eersteFout, onFout])

  if (weergave === 'offerte') {
    const regelMarge = (r: RegelItem): number | null => {
      if (!toonMarge || typeof r.inkoop_ex !== 'number' || !(Number(r.prijs) > 0)) return null
      return Math.round(((Number(r.prijs) - r.inkoop_ex) / Number(r.prijs)) * 1000) / 10
    }
    const pct = (n: number) => `${String(n).replace('.', ',')}%`
    const zonderPrijs = (r: RegelItem) => !Number(r.prijs)

    const kolommen: LijstKolom<RegelItem>[] = [
      {
        sleutel: 'oms', kop: 'Omschrijving', mobielLabel: false,
        cel: (regel, i) => (
          <div className={s.omsCel}>
            <label className={s.mobielLabel} htmlFor={`regel-oms-${i}`}>Omschrijving</label>
            <Invoer
              id={`regel-oms-${i}`}
              ref={el => { omsRefs.current[i] = el }}
              aria-label={`Omschrijving regel ${i + 1}`}
              placeholder="Bijv. Montage thuisbatterij"
              value={regel.omschrijving}
              onChange={e => update(i, 'omschrijving', e.target.value)}
              className={s.omsInvoer}
            />
            {(regel.beschrijving || toelichtingOpen.has(i)) ? (
              <Tekstvak
                aria-label={`Toelichting regel ${i + 1}`}
                placeholder="Toelichting voor de klant — Shift+Enter voor een nieuwe regel"
                value={regel.beschrijving ?? ''}
                onChange={e => update(i, 'beschrijving', e.target.value)}
                rows={2}
                className={s.toelichting}
              />
            ) : null}
            <div className={s.meta}>
              {!(regel.beschrijving || toelichtingOpen.has(i)) && (
                <button type="button" className={s.metaKnop} onClick={() => setToelichtingOpen(prev => new Set(prev).add(i))}>
                  + toelichting
                </button>
              )}
              <label className={s.btwKeuze}>
                <span>Btw</span>
                <select value={regel.btw} onChange={e => update(i, 'btw', e.target.value)} aria-label={`Btw regel ${i + 1}`}>
                  <option value={0}>0%</option>
                  <option value={9}>9%</option>
                  <option value={21}>21%</option>
                </select>
              </label>
              {regel.product_id != null && <StatusLabel toon="accent" klein>product</StatusLabel>}
              {isUitSchouwing(regel) && <StatusLabel toon="accent" klein title="Intern: deze regel komt uit de schouwing. De klant ziet dit niet.">uit schouwing</StatusLabel>}
              {toonMarge && typeof regel.inkoop_ex === 'number' && <span>inkoop {formatEuro(regel.inkoop_ex)} p/st.</span>}
            </div>
          </div>
        ),
      },
      {
        sleutel: 'aantal', kop: 'Aantal', uitlijning: 'rechts', breedte: '84px', mobiel: 'half', mobielLabel: false,
        cel: (regel, i) => (
          <>
            <label className={s.mobielLabel} htmlFor={`regel-aantal-${i}`}>Aantal</label>
            <Invoer
              id={`regel-aantal-${i}`}
              aria-label={`Aantal regel ${i + 1}`}
              type="number" min="0.1" step="0.1" inputMode="decimal"
              value={regel.aantal}
              onChange={e => update(i, 'aantal', e.target.value)}
              onFocus={e => e.target.select()}
              className={s.getalInvoer}
            />
          </>
        ),
      },
      {
        sleutel: 'prijs', kop: 'Prijs ex btw', uitlijning: 'rechts', breedte: '140px', mobiel: 'half', mobielLabel: false,
        cel: (regel, i) => (
          <div className={zonderPrijs(regel) && !(prijsInput[i] ?? '').trim() ? s.prijsLeeg : undefined}>
            <BedragVeld
              label="Prijs ex btw"
              id={`regel-prijs-${i}`}
              naam="Prijs"
              negatiefToegestaan
              waarde={prijsInput[i] ?? ''}
              onWijzig={(t, n) => updatePrijsStr(i, t, n)}
              placeholder="Vul in"
              className={s.prijsVeld}
            />
          </div>
        ),
      },
      {
        sleutel: 'totaal', kop: 'Totaal', uitlijning: 'rechts', breedte: '112px', mobiel: 'half',
        cel: regel => <span className={`${s.totaal} bedrag`}>{formatEuro(Number(regel.aantal) * Number(regel.prijs))}</span>,
      },
      ...(toonMarge ? [{
        sleutel: 'marge', kop: 'Marge', uitlijning: 'rechts', breedte: '72px', mobiel: 'half',
        cel: (regel: RegelItem) => {
          const m = regelMarge(regel)
          return m === null
            ? <span className={s.gedempt} title={regel.product_id != null ? 'Geen inkoopprijs bekend' : 'Alleen bij productregels met inkoopprijs'}>—</span>
            : <span className={`bedrag ${m >= 0 ? s.margePlus : s.margeMin}`}>{pct(m)}</span>
        },
      } satisfies LijstKolom<RegelItem>] : []),
      {
        sleutel: 'weg', kop: <span className={s.srOnly}>Verwijderen</span>, breedte: '48px', mobiel: 'verborgen', uitlijning: 'rechts',
        cel: (_regel, i) => (
          <button
            type="button"
            className={s.wegKnop}
            onClick={() => removeRegel(i)}
            disabled={regels.length === 1}
            aria-label={`Regel ${i + 1} verwijderen`}
            title={regels.length === 1 ? 'Een offerte heeft minstens één regel' : 'Regel verwijderen'}
          >
            <Icon name="trash" size={18} />
          </button>
        ),
      },
    ]

    return (
      <div className={s.regels}>
        <input type="hidden" name="regels_json" value={JSON.stringify(regels)} />
        <input type="hidden" name="korting_pct" value={korting} />
        <input type="hidden" name="btw_pct" value={btw} />

        <div className={s.kop}>
          <h2 className={s.titel}>Regels</h2>
          <div className={s.knoppen}>
            <Knop soort="rustig" onClick={addRegel} icoon={<Icon name="plus" size={16} />}>Regel</Knop>
            {productKiezer && (
              <Knop soort="rustig" onClick={openKiezer} aria-haspopup="dialog" icoon={<Icon name="plus" size={16} />}>Product</Knop>
            )}
            {onUitPakket && (
              <Knop soort="zacht" onClick={onUitPakket} aria-haspopup="dialog">
                <span className={s.alleenLaptop}>Uit pakket…</span><span className={s.alleenMobiel}>Pakket</span>
              </Knop>
            )}
          </div>
        </div>

        <Lijst
          label="Offerteregels"
          items={regels}
          kolommen={kolommen}
          rijSleutel={(_r, i) => i}
          isOpen={(_r, i) => openRij === i}
          samenvatting={(regel, i) => {
            const m = regelMarge(regel)
            return (
              <button type="button" className={s.samenvatting} onClick={() => setOpenRij(i)} aria-expanded={false}
                aria-label={`Regel ${i + 1} bewerken: ${regel.omschrijving || 'nieuwe regel'}`}>
                <span className={s.samTitel}>
                  {regel.omschrijving || <em>Nieuwe regel</em>}
                  {regel.product_id != null && <StatusLabel toon="accent" klein>product</StatusLabel>}
                  {isUitSchouwing(regel) && <StatusLabel toon="accent" klein>uit schouwing</StatusLabel>}
                </span>
                {regel.beschrijving && <span className={s.samSub}>{regel.beschrijving.split('\n')[0]}</span>}
                <span className={s.samRij}>
                  <span className={zonderPrijs(regel) ? s.samOntbreekt : s.samMaal}>
                    {String(regel.aantal).replace('.', ',')} × {zonderPrijs(regel) ? 'prijs invullen' : formatEuro(Number(regel.prijs))}
                  </span>
                  <span className={`${s.samTotaal} bedrag`}>{formatEuro(Number(regel.aantal) * Number(regel.prijs))}</span>
                </span>
                {m !== null && <span className={m >= 0 ? s.margePlus : s.margeMin}>Marge {pct(m)}</span>}
              </button>
            )
          }}
          mobielVoet={(_regel, i) => (
            <div className={s.voet}>
              <Knop soort="primair" onClick={() => setOpenRij(null)}>Klaar</Knop>
              <Knop soort="gevaar" onClick={() => removeRegel(i)} disabled={regels.length === 1}
                uitReden="Een offerte heeft minstens één regel" redenAlleenTitel>Verwijderen</Knop>
            </div>
          )}
        />

        <div className={s.onder}>
          {metKorting && (
            <BedragVeld
              label="Korting (€)"
              naam="Korting"
              waarde={kortingInput}
              onWijzig={updateKorting}
              extraFout={kortingFout && !bedragFout(kortingInput, { naam: 'Korting' }) ? kortingFout : null}
              className={s.kortingVeld}
            />
          )}
          <div className={s.btwVeld}>
            <label className={s.onderLabel} htmlFor="offerte-btw">Btw %</label>
            <Keuzelijst id="offerte-btw" value={btw} onChange={e => { const v = Number(e.target.value); setBtw(v); onChange?.(regels, korting, v) }}>
              <option value={0}>0%</option>
              <option value={9}>9%</option>
              <option value={21}>21%</option>
            </Keuzelijst>
          </div>
        </div>
        {toonMarge && <p className={s.prive}>Marge en inkoop ziet alleen jij — niet de klant.</p>}

        {productKiezer && (
          <Venster open={kiezerOpen} onSluit={() => { setKiezerOpen(false); setProductZoek('') }} titel="Product toevoegen">
            <Invoer
              type="search"
              aria-label="Zoek een product"
              placeholder="Zoek op merk of model"
              value={productZoek}
              onChange={e => setProductZoek(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') e.preventDefault() }}
            />
            <div className={s.kiezerLijst} aria-live="polite">
              {productFout && <p className={s.fout}>{productFout}</p>}
              {producten === null && !productFout && <p className={s.gedempt}>Producten laden…</p>}
              {producten !== null && productKeuzes.length === 0 && (
                <p className={s.gedempt}>Geen actieve producten gevonden. Beheer de lijst via <a href="/producten">Producten &amp; prijzen</a>.</p>
              )}
              {productKeuzes.map(p => (
                <button key={p.id} type="button" className={s.product} onClick={() => kiesProduct(p)}>
                  <span>
                    <span className={s.productNaam}>{productNaam(p)}</span>
                    {p.capaciteit_kwh !== null && <span className={s.gedempt}>{String(p.capaciteit_kwh).replace('.', ',')} kWh</span>}
                  </span>
                  <span className={`bedrag ${p.verkoopprijs_ex === null ? s.samOntbreekt : s.productPrijs}`}>
                    {p.verkoopprijs_ex === null ? 'prijs invullen' : formatEuro(p.verkoopprijs_ex)}
                  </span>
                </button>
              ))}
            </div>
          </Venster>
        )}
      </div>
    )
  }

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
              <BedragInput
                naam="Prijs"
                negatiefToegestaan
                value={prijsInput[i] ?? ''}
                onChange={(t, n) => updatePrijsStr(i, t, n)}
                style={{ padding: '7px 8px', textAlign: 'right' }}
                foutStijl={{ textAlign: 'right' }}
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
            <button
              className="regel-del"
              type="button"
              onClick={() => removeRegel(i)}
              disabled={regels.length === 1}
              style={{ background: 'none', border: 'none', cursor: regels.length === 1 ? 'not-allowed' : 'pointer', color: '#dc2626', padding: '4px', opacity: regels.length === 1 ? .3 : 1 }}
              title="Verwijder regel"
            >
              <Icon name="trash" size={18} />
            </button>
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
        {metKorting && <div className="form-group" style={{ margin: 0 }}>
          <label className="form-label">Korting (€)</label>
          <div style={{ position: 'relative' }}>
            <span style={{ position: 'absolute', left: 10, top: 19, transform: 'translateY(-50%)', color: 'var(--text-soft)', fontSize: '.88rem', pointerEvents: 'none' }}>€</span>
            <BedragInput
              naam="Korting"
              min={0}
              value={kortingInput}
              onChange={updateKorting}
              extraFout={kortingFout}
              style={{ width: 130, paddingLeft: 24 }}
            />
          </div>
        </div>}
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
