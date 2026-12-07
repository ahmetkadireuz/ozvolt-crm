'use client'

import { useEffect, useMemo, useState } from 'react'
import FotoKiezer, { type FotoWaarde } from '@/components/FotoKiezer'
import { berekenTotalen, formatEuro, type RegelItem } from '@/lib/utils'
import {
  batterijIngevuld, berekenRekenvoorbeeld, berekenSysteem, fmtGetal, fmtKwh, leesBatterij, leesPubliekProduct,
  nettoInvestering, productNaam, terugverdientijd, type PubliekProduct,
} from '@/lib/thuisbatterij'

// Blok "Thuisbatterij" op de offerte in het CRM. Alles wat hier staat, gaat als offertes.batterij
// mee met "Offerte opslaan". Getallen mogen met komma; lege velden vallen weg op de klantpagina.

type Ruw = Record<string, any>

const alsTekst = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'number' ? String(v).replace('.', ',') : String(v))

export function naarRuw(b: unknown): Ruw {
  const c = leesBatterij(b)
  if (!c) return { rekenvoorbeeld: {}, noodstroom: { stand: 'niet' }, btw: {}, schouw_fotos: [] }
  const rv = c.rekenvoorbeeld, ns = c.noodstroom
  return {
    omvormer_id: c.omvormer_id ? String(c.omvormer_id) : '',
    module_id: c.module_id ? String(c.module_id) : '',
    modules: alsTekst(c.modules),
    aanvraag: c.aanvraag, aansluiting: c.aansluiting,
    jaarverbruik_kwh: alsTekst(c.jaarverbruik_kwh), zonnepanelen: alsTekst(c.zonnepanelen),
    advies: c.advies,
    omslag_foto: c.omslag_foto, schouw_fotos: c.schouw_fotos,
    rekenvoorbeeld: {
      aan: rv.aan,
      laad1: alsTekst(rv.laad1), lever1: alsTekst(rv.lever1), kwh1: alsTekst(rv.kwh1),
      laad2: alsTekst(rv.laad2), lever2: alsTekst(rv.lever2), kwh2: alsTekst(rv.kwh2),
      cycli_per_dag: alsTekst(rv.cycli_per_dag), dagen_per_jaar: alsTekst(rv.dagen_per_jaar),
      opbrengst_jaar_hand: alsTekst(rv.opbrengst_jaar_hand), terugverdien_hand: alsTekst(rv.terugverdien_hand),
    },
    noodstroom: { stand: ns.stand, reserve_kwh: alsTekst(ns.reserve_kwh), vermogen_kw: alsTekst(ns.vermogen_kw), meerprijs_ex: alsTekst(ns.meerprijs_ex) },
    btw: { aan: c.btw.aan, teruggaaf: alsTekst(c.btw.teruggaaf) },
  }
}

function Veld({ label, children, breed }: { label: string; children: React.ReactNode; breed?: boolean }) {
  return (
    <div className="form-group" style={breed ? { gridColumn: '1 / -1' } : undefined}>
      <label className="form-label">{label}</label>
      {children}
    </div>
  )
}

export type BatterijStandaard = { batterij: any; regels: RegelItem[]; bron: 'opgeslagen' | 'start' }

export default function ThuisbatterijEditor({ begin, regels, kortingBedrag, btwPct, offerteId, disabled, onChange, onStandaard }: {
  begin: unknown
  regels: RegelItem[]
  kortingBedrag: number
  btwPct: number
  offerteId: number
  disabled?: boolean
  onChange: (ruw: Ruw) => void
  /** Standaard toepassen: het formulier zet regels en blok opnieuw neer */
  onStandaard?: (s: BatterijStandaard) => void
}) {
  const [b, setB] = useState<Ruw>(() => naarRuw(begin))
  const [standaardMelding, setStandaardMelding] = useState('')

  async function standaardInvullen() {
    setStandaardMelding('')
    const res = await fetch('/api/instellingen/batterij-standaard', { cache: 'no-store' })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || !data.standaard) { setStandaardMelding(data.error ?? 'Nog geen standaard: zet eerst een AlphaESS-omvormer en -module in de productlijst.'); return }
    const heeftRegels = regels.some(r => r.omschrijving?.trim() || Number(r.prijs))
    if (heeftRegels && !confirm('De regels en het blok Thuisbatterij worden vervangen door de standaard. Doorgaan?')) return
    onStandaard?.(data.standaard)
  }

  async function alsStandaardOpslaan() {
    if (!confirm('Dit blok en de huidige regels opslaan als standaard voor nieuwe thuisbatterij-offertes? Schouwfoto’s gaan niet mee.')) return
    const res = await fetch('/api/instellingen/batterij-standaard', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ batterij: b, regels }),
    })
    const data = await res.json().catch(() => ({}))
    setStandaardMelding(res.ok ? 'Opgeslagen als standaard.' : data.error ?? 'Opslaan mislukt')
  }
  const [producten, setProducten] = useState<PubliekProduct[] | null>(null)

  useEffect(() => {
    let weg = false
    fetch('/api/producten?actief=1').then(r => r.json()).then(d => {
      if (!weg) setProducten((d.producten ?? []).map(leesPubliekProduct).filter(Boolean))
    }).catch(() => { if (!weg) setProducten([]) })
    return () => { weg = true }
  }, [])

  function zet(pad: string, waarde: any) {
    setB(oud => {
      const nieuw: Ruw = JSON.parse(JSON.stringify(oud))
      const delen = pad.split('.')
      let o = nieuw
      for (const d of delen.slice(0, -1)) o = o[d] ??= {}
      o[delen[delen.length - 1]] = waarde
      onChange(nieuw)
      return nieuw
    })
  }
  const inv = (pad: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => {
    const waarde = pad.split('.').reduce((o: any, d) => o?.[d], b) ?? ''
    return <input className="form-ctrl" value={waarde} disabled={disabled} onChange={e => zet(pad, e.target.value)} {...props} />
  }
  const getalInv = (pad: string, placeholder = '') => inv(pad, { inputMode: 'decimal', placeholder })

  const omvormers = (producten ?? []).filter(p => p.categorie === 'omvormer')
  const modules = (producten ?? []).filter(p => p.categorie === 'thuisbatterij')

  // Voorbeeld van de berekening met de producten zoals ze nu in de lijst staan
  const reken = useMemo(() => {
    const c = leesBatterij(b)
    if (!c || !batterijIngevuld(c)) return null
    const vind = (id: number | null) => (id ? (producten ?? []).find(p => p.id === id) ?? null : null)
    c.snapshot = { omvormer: vind(c.omvormer_id), module: vind(c.module_id) }
    const s = berekenSysteem(c)
    const tot = berekenTotalen(regels, kortingBedrag, btwPct)
    const rv = c.rekenvoorbeeld.aan ? berekenRekenvoorbeeld(c, s) : null
    const netto = nettoInvestering(c, tot.inclBtw)
    const tvt = c.rekenvoorbeeld.aan ? terugverdientijd(c, netto ?? tot.inclBtw, rv) : null
    return { c, s, tot, rv, netto, tvt }
  }, [b, producten, regels, kortingBedrag, btwPct])

  const rv = b.rekenvoorbeeld ?? {}
  const ns = b.noodstroom ?? {}
  const schouw: FotoWaarde[] = b.schouw_fotos ?? []
  const subkop = (t: string) => <div className="zk-label" style={{ margin: '14px 0 8px', fontWeight: 600, color: 'var(--navy)' }}>{t}</div>
  const grid: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: '0 12px' }
  const schakel = (pad: string, aan: boolean, tekst: string) => (
    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '.86rem', cursor: disabled ? 'default' : 'pointer', margin: '4px 0 10px' }}>
      <input type="checkbox" checked={!!aan} disabled={disabled} onChange={e => zet(pad, e.target.checked)} style={{ width: 18, height: 18 }} />
      {tekst}
    </label>
  )

  return (
    <div>
      <div style={{ fontSize: '.76rem', color: 'var(--text-soft)', marginBottom: 10 }}>
        Kies een systeem, dan krijgt de klant de volledige batterij-offerte: situatie en advies, slim verdienen, systeem,
        specificaties, noodstroom en btw. Lege velden komen niet op de pagina.
      </div>
      {!disabled && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 6 }}>
          <button type="button" className="btn btn-primary btn-sm" onClick={standaardInvullen}>Standaard invullen</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={alsStandaardOpslaan}>Opslaan als standaard</button>
          {standaardMelding && <span style={{ fontSize: '.78rem', color: 'var(--text-soft)' }}>{standaardMelding}</span>}
        </div>
      )}

      {subkop('Systeem')}
      <div style={grid}>
        <Veld label="Omvormer">
          <select className="form-ctrl" value={b.omvormer_id ?? ''} disabled={disabled} onChange={e => zet('omvormer_id', e.target.value)}>
            <option value="">{producten === null ? 'Laden…' : 'Geen / in de batterij'}</option>
            {omvormers.map(p => <option key={p.id} value={p.id}>{productNaam(p)}</option>)}
          </select>
        </Veld>
        <Veld label="Batterijmodule">
          <select className="form-ctrl" value={b.module_id ?? ''} disabled={disabled} onChange={e => zet('module_id', e.target.value)}>
            <option value="">{producten === null ? 'Laden…' : 'Kies een batterij'}</option>
            {modules.map(p => <option key={p.id} value={p.id}>{productNaam(p)}{p.capaciteit_kwh ? ` · ${fmtKwh(p.capaciteit_kwh)}` : ''}</option>)}
          </select>
        </Veld>
        <Veld label="Aantal modules">{inv('modules', { inputMode: 'numeric', placeholder: '1' })}</Veld>
      </div>
      {reken && (
        <div className="zk-uitleg" style={{ marginTop: -6 }}>
          {[
            reken.s.totaalKwh !== null && reken.s.kwhPerModule !== null && `${reken.s.modules} × ${fmtKwh(reken.s.kwhPerModule)} = ${fmtKwh(reken.s.totaalKwh)}`,
            reken.s.omvormerKw !== null && `omvormer ${fmtGetal(reken.s.omvormerKw, 1)} kW`,
            reken.s.gewichtKg !== null && `${fmtGetal(reken.s.gewichtKg, 1)} kg`,
            reken.s.module && !reken.s.module.foto_url && 'batterij heeft nog geen productfoto',
          ].filter(Boolean).join(' · ')}
        </div>
      )}
      {producten !== null && modules.length === 0 && (
        <div className="zk-uitleg">Nog geen thuisbatterijen in de productlijst. Voeg ze toe bij Producten &amp; prijzen.</div>
      )}

      {subkop('Situatie')}
      <div style={grid}>
        <Veld label="Aanvraag">{inv('aanvraag', { placeholder: 'bv. Thuisbatterij bij bestaande zonnepanelen', maxLength: 300 })}</Veld>
        <Veld label="Aansluiting">
          <select className="form-ctrl" value={b.aansluiting ?? ''} disabled={disabled} onChange={e => zet('aansluiting', e.target.value)}>
            <option value="">Niet tonen</option><option value="1-fase">1-fase</option><option value="3-fase">3-fase</option>
          </select>
        </Veld>
        <Veld label="Jaarverbruik (kWh)">{getalInv('jaarverbruik_kwh')}</Veld>
        <Veld label="Zonnepanelen (aantal)">{inv('zonnepanelen', { inputMode: 'numeric' })}</Veld>
      </div>
      <Veld label="Ons advies">
        <textarea className="form-ctrl" rows={4} value={b.advies ?? ''} disabled={disabled} maxLength={3000}
          onChange={e => zet('advies', e.target.value)} placeholder="Persoonlijk advies voor deze klant, in de u-vorm" />
      </Veld>

      {subkop('Foto’s')}
      <FotoKiezer waarde={b.omslag_foto ?? null} onChange={f => zet('omslag_foto', f)} disabled={disabled}
        endpoint={`/api/offertes/${offerteId}/upload`} extra={{ soort: 'foto' }} maxZijde={2400}
        label="Omslagfoto" uitleg="De woning, de opstelplaats of een eigen opgeleverd project. Leeg: de standaard omslagfoto uit Instellingen." />
      {[0, 1].map(i => (
        <FotoKiezer key={i} waarde={schouw[i] ?? null} disabled={disabled} bijschrift
          onChange={f => { const n = [...schouw]; if (f) n[i] = f; else n.splice(i, 1); zet('schouw_fotos', n.filter(Boolean)) }}
          endpoint={`/api/offertes/${offerteId}/upload`} extra={{ soort: 'foto' }} maxZijde={1600}
          label={i === 0 ? 'Schouwfoto 1 (bv. meterkast)' : 'Schouwfoto 2 (bv. opstelplaats)'} />
      )).slice(0, Math.min(2, schouw.length + 1))}

      {subkop('Rekenvoorbeeld (slim verdienen)')}
      {schakel('rekenvoorbeeld.aan', rv.aan, 'Rekenvoorbeeld, opbrengst en terugverdientijd tonen')}
      {rv.aan && (
        <>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 8 }}>
            {([['dynamisch', 'Dynamisch contract (handelen op prijsverschil)'], ['zon', 'Eigen zonnestroom (vast contract)']] as const).map(([st, tekst]) => (
              <label key={st} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '.86rem', cursor: 'pointer' }}>
                <input type="radio" name="rekenvoorbeeld-soort" checked={(rv.soort === 'zon' ? 'zon' : 'dynamisch') === st} disabled={disabled} onChange={() => zet('rekenvoorbeeld.soort', st)} />
                {tekst}
              </label>
            ))}
          </div>
          {rv.soort === 'zon' ? (
            <>
              <div style={{ fontSize: '.76rem', color: 'var(--text-soft)', marginBottom: 8 }}>
                Zonnestroom van overdag die de klant ’s avonds en ’s nachts zelf gebruikt. Prijzen in € per kWh, kijk op de energierekening van de klant.
              </div>
              <div style={grid}>
                <Veld label="Vergoeding teruglevering">{getalInv('rekenvoorbeeld.laad2', '0,05')}</Veld>
                <Veld label="Stroomprijs (inkoop)">{getalInv('rekenvoorbeeld.lever2', '0,28')}</Veld>
                <Veld label="kWh per dag zelf gebruikt">{getalInv('rekenvoorbeeld.kwh2', 'bv. 15')}</Veld>
                <Veld label="Dagen met genoeg zon">{getalInv('rekenvoorbeeld.dagen_per_jaar', '365')}</Veld>
              </div>
              <div className="zk-uitleg" style={{ marginTop: -6, marginBottom: 10 }}>
                kWh per dag: het avond- en nachtverbruik, maar niet meer dan het zonne-overschot en de batterij. Dagen: in de winter is er weinig overschot, reken met ca. 220–260.
              </div>
            </>
          ) : (
            <>
            <div style={{ fontSize: '.76rem', color: 'var(--text-soft)', marginBottom: 8 }}>Prijzen in € per kWh. kWh leeg = de bruikbare capaciteit van het systeem.</div>
            <div style={grid}>
              <Veld label="Blok 1 · laden (nacht)">{getalInv('rekenvoorbeeld.laad1', '0,10')}</Veld>
              <Veld label="Blok 1 · leveren (ochtend)">{getalInv('rekenvoorbeeld.lever1', '0,34')}</Veld>
              <Veld label="Blok 1 · kWh">{getalInv('rekenvoorbeeld.kwh1')}</Veld>
              <Veld label="Blok 2 · laden (middag)">{getalInv('rekenvoorbeeld.laad2', '0,06')}</Veld>
              <Veld label="Blok 2 · leveren (avond)">{getalInv('rekenvoorbeeld.lever2', '0,30')}</Veld>
              <Veld label="Blok 2 · kWh">{getalInv('rekenvoorbeeld.kwh2')}</Veld>
              <Veld label="Cycli per dag">{getalInv('rekenvoorbeeld.cycli_per_dag', 'aantal blokken')}</Veld>
              <Veld label="Dagen per jaar">{getalInv('rekenvoorbeeld.dagen_per_jaar', '365')}</Veld>
            </div>
            </>
          )}
          {reken?.rv && (
            <div className="zk-uitleg" style={{ marginTop: -6, marginBottom: 10 }}>
              Berekend: {formatEuro(reken.rv.perDag)} per dag · {formatEuro(reken.rv.perJaarBerekend)} per jaar
            </div>
          )}
          <div style={grid}>
            <Veld label="Opbrengst per jaar, met de hand (€)">{getalInv('rekenvoorbeeld.opbrengst_jaar_hand', reken?.rv ? String(reken.rv.perJaarBerekend) : '')}</Veld>
            <Veld label="Terugverdientijd, met de hand (jaar)">{getalInv('rekenvoorbeeld.terugverdien_hand', reken?.tvt !== null && reken?.tvt !== undefined && !b.rekenvoorbeeld?.terugverdien_hand ? fmtGetal(reken.tvt, 1) : '')}</Veld>
          </div>
          {reken?.tvt !== null && reken?.tvt !== undefined && (
            <div className="zk-uitleg" style={{ marginTop: -6 }}>Terugverdientijd op de offerte: ca. {fmtGetal(reken.tvt, 1)} jaar (indicatief)</div>
          )}
        </>
      )}

      {subkop('Noodstroom')}
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 10 }}>
        {(['inbegrepen', 'optie', 'niet'] as const).map(st => (
          <label key={st} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '.86rem', cursor: 'pointer' }}>
            <input type="radio" name="noodstroom-stand" checked={(ns.stand ?? 'niet') === st} disabled={disabled} onChange={() => zet('noodstroom.stand', st)} />
            {st === 'inbegrepen' ? 'Inbegrepen' : st === 'optie' ? 'Optie' : 'Niet tonen'}
          </label>
        ))}
      </div>
      {ns.stand && ns.stand !== 'niet' && (
        <div style={grid}>
          <Veld label="Reserve bij uitval (kWh)">{getalInv('noodstroom.reserve_kwh')}</Veld>
          <Veld label="Vermogen (kW)">{getalInv('noodstroom.vermogen_kw', reken?.s.omvormer?.specs.noodstroom_kw ?? '')}</Veld>
          {ns.stand === 'optie' && <Veld label="Meerprijs excl. btw (€)">{getalInv('noodstroom.meerprijs_ex')}</Veld>}
        </div>
      )}

      {subkop('Btw-teruggaaf')}
      {schakel('btw.aan', b.btw?.aan, 'Hoofdstuk btw-teruggaaf en netto investering tonen')}
      {b.btw?.aan && (
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div style={{ flex: '0 1 220px' }}><Veld label="Btw-teruggaaf, indicatief (€)">{getalInv('btw.teruggaaf')}</Veld></div>
          {reken && reken.tot.btw > 0 && (
            <button type="button" className="btn btn-ghost btn-sm" style={{ marginBottom: 16 }} disabled={disabled}
              onClick={() => zet('btw.teruggaaf', alsTekst(Math.round(reken.tot.btw * 100) / 100))}>
              Btw van de offerte gebruiken ({formatEuro(reken.tot.btw)})
            </button>
          )}
          {reken?.netto !== null && reken?.netto !== undefined && (
            <div className="zk-uitleg" style={{ marginBottom: 16 }}>Netto investering: {formatEuro(reken.netto)}</div>
          )}
        </div>
      )}
    </div>
  )
}
