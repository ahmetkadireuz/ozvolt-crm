'use client'

import { useEffect, useState } from 'react'
import Icon from '@/components/Icon'
import { BedragVeld, Invoer, Keuzelijst, Knop, StatusLabel, Tekstvak } from '@/components/ui'
import { bedragInvoerTekst, rondCenten } from '@/lib/bedrag'
import { formatEuro } from '@/lib/utils'
import { meerprijsInclBtw, type OfferteSjabloon, type UoItem, type UoSoort } from '@/lib/uitgangspunten'

interface Props {
  initialItems?: UoItem[]
  btwPct: number
  disabled?: boolean
  onChange?: (items: UoItem[]) => void
  /**
   * Alleen deze soort tonen en toevoegen (offerte-editor: aparte secties "Opties" en "Uitgangspunten").
   * De ouder geeft dan alleen items van die soort mee en voegt ze zelf weer samen.
   */
  soort?: UoSoort
}

const SOORT_LABEL: Record<UoSoort, { label: string; toon: 'accent' | 'oranje' }> = {
  uitgangspunt: { label: 'Uitgangspunt', toon: 'accent' },
  optie:        { label: 'Optie',        toon: 'oranje' },
}

const kleineKnop: React.CSSProperties = {
  background: 'var(--kleur-oppervlak)', border: '1px solid var(--kleur-lijn)', borderRadius: 10, cursor: 'pointer',
  color: 'var(--kleur-tekst)', padding: '0 10px', minHeight: 36, minWidth: 36, fontSize: '.8125rem', lineHeight: 1.2, fontFamily: 'inherit',
}

function Badge({ soort }: { soort: UoSoort }) {
  const s = SOORT_LABEL[soort]
  return <StatusLabel toon={s.toon} klein>{s.label}</StatusLabel>
}

/** Meerprijs als tekst (Nederlandse notatie); het item krijgt het gelezen getal of null. */
function MeerprijsVeld({ waarde, disabled, onWaarde }: { waarde: number | null; disabled?: boolean; onWaarde: (n: number | null) => void }) {
  const [tekst, setTekst] = useState(() => bedragInvoerTekst(waarde))
  return (
    <div style={{ width: 170 }}>
      <BedragVeld label="Meerprijs excl. btw" naam="Meerprijs" waarde={tekst} disabled={disabled}
        onWijzig={(t, n, geldig) => { setTekst(t); if (geldig) onWaarde(n === null ? null : rondCenten(n)) }} />
    </div>
  )
}

function ItemVelden({ item, btwPct, disabled, onUpdate, vasteSoort = false }: {
  item: UoItem; btwPct: number; disabled?: boolean; onUpdate: (patch: Partial<UoItem>) => void
  /** Soort niet te wijzigen (de sectie bepaalt de soort) */
  vasteSoort?: boolean
}) {
  return (
    <>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
        {!vasteSoort && (
          <Keuzelijst
            aria-label="Soort"
            value={item.soort}
            disabled={disabled}
            onChange={e => onUpdate({ soort: e.target.value as UoSoort, meerprijs: e.target.value === 'optie' ? item.meerprijs : null })}
            style={{ width: 150, flex: '0 0 auto' }}
          >
            <option value="uitgangspunt">Uitgangspunt</option>
            <option value="optie">Optie</option>
          </Keuzelijst>
        )}
        <Invoer
          aria-label={item.soort === 'optie' ? 'Titel van de optie' : 'Titel van het uitgangspunt'}
          placeholder={item.soort === 'optie' ? 'Bijv. HomeWizard P1 Meter' : 'Bijv. Uitgangspunten standaardinstallatie'}
          value={item.titel}
          disabled={disabled}
          onChange={e => onUpdate({ titel: e.target.value })}
          style={{ fontWeight: 600, flex: '1 1 200px', minWidth: 0, width: 'auto' }}
        />
      </div>
      <Tekstvak
        aria-label="Tekst voor de klant"
        rows={4}
        placeholder={'Tekst voor de klant. Begin een regel met * of - voor een opsomming.'}
        value={item.tekst}
        disabled={disabled}
        onChange={e => onUpdate({ tekst: e.target.value })}
        style={{ fontSize: '.9375rem' }}
      />
      {item.soort === 'optie' && (
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, flexWrap: 'wrap', marginTop: 8 }}>
          <MeerprijsVeld waarde={item.meerprijs} disabled={disabled} onWaarde={n => onUpdate({ meerprijs: n })} />
          {item.meerprijs !== null && Number.isFinite(item.meerprijs) && (
            <span style={{ fontSize: '.8125rem', color: 'var(--kleur-gedempt)', paddingBottom: 12 }}>
              = <span className="bedrag">{formatEuro(meerprijsInclBtw(item.meerprijs, btwPct))}</span> incl. {btwPct}% btw · telt niet mee in het totaal
            </span>
          )}
        </div>
      )}
    </>
  )
}

export default function UitgangspuntenOptiesEditor({ initialItems = [], btwPct, disabled = false, onChange, soort }: Props) {
  const [items, setItems] = useState<UoItem[]>(initialItems)
  const [sjablonen, setSjablonen] = useState<OfferteSjabloon[] | null>(null)
  const [laden, setLaden] = useState(false)
  const [beheer, setBeheer] = useState(false)
  const [bewerkId, setBewerkId] = useState<number | null>(null)
  const [bewerk, setBewerk] = useState<UoItem | null>(null)
  const [melding, setMelding] = useState<string | null>(null)

  useEffect(() => { if (!disabled) laadSjablonen() }, [disabled]) // eslint-disable-line react-hooks/exhaustive-deps

  function zet(updated: UoItem[]) {
    setItems(updated)
    onChange?.(updated)
  }

  function updateItem(index: number, patch: Partial<UoItem>) {
    zet(items.map((item, i) => (i === index ? { ...item, ...patch } : item)))
  }

  function verplaats(index: number, richting: -1 | 1) {
    const doel = index + richting
    if (doel < 0 || doel >= items.length) return
    const updated = [...items]
    ;[updated[index], updated[doel]] = [updated[doel], updated[index]]
    zet(updated)
  }

  async function laadSjablonen(): Promise<OfferteSjabloon[]> {
    if (sjablonen) return sjablonen
    setLaden(true)
    const res = await fetch('/api/offerte-sjablonen', { cache: 'no-store' })
    const data = await res.json().catch(() => ({}))
    setLaden(false)
    const lijst: OfferteSjabloon[] = Array.isArray(data.sjablonen) ? data.sjablonen : []
    setSjablonen(lijst)
    return lijst
  }

  function voegSjabloonIn(id: number) {
    const s = sjablonen?.find(x => x.id === id)
    if (!s) return
    zet([...items, { soort: s.soort, titel: s.titel, tekst: s.tekst, meerprijs: s.meerprijs }])
  }

  async function opslaanAlsSjabloon(item: UoItem) {
    if (!item.titel.trim()) { setMelding('Geef het item eerst een titel.'); return }
    const res = await fetch('/api/offerte-sjablonen', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || !data.sjabloon) { setMelding(data.error ?? 'Sjabloon opslaan mislukt'); return }
    setSjablonen(prev => (prev ? [...prev, data.sjabloon] : prev))
    setMelding(`Opgeslagen als sjabloon: ${data.sjabloon.titel}`)
  }

  async function bewaarSjabloon() {
    if (bewerkId === null || !bewerk) return
    const res = await fetch(`/api/offerte-sjablonen/${bewerkId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bewerk),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || !data.sjabloon) { setMelding(data.error ?? 'Sjabloon bijwerken mislukt'); return }
    setSjablonen(prev => prev?.map(s => (s.id === bewerkId ? data.sjabloon : s)) ?? prev)
    setBewerkId(null)
    setBewerk(null)
  }

  async function verwijderSjabloon(s: OfferteSjabloon) {
    if (!confirm(`Sjabloon "${s.titel}" verwijderen? Offertes waarin het al staat blijven ongewijzigd.`)) return
    const res = await fetch(`/api/offerte-sjablonen/${s.id}`, { method: 'DELETE' })
    if (!res.ok) { setMelding('Sjabloon verwijderen mislukt'); return }
    setSjablonen(prev => prev?.filter(x => x.id !== s.id) ?? prev)
  }

  return (
    <div>
      {items.map((item, i) => (
        <div key={i} style={{ marginBottom: 10, background: 'var(--kleur-oppervlak-zacht)', border: '1px solid var(--kleur-lijn)', borderRadius: 14, padding: '12px 14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
            {soort ? <span style={{ fontSize: '.8125rem', fontWeight: 600, color: 'var(--kleur-gedempt)' }}>{SOORT_LABEL[soort].label} {i + 1}</span> : <Badge soort={item.soort} />}
            <span style={{ flex: 1 }} />
            {!disabled && (
              <>
                <button type="button" style={kleineKnop} disabled={i === 0} onClick={() => verplaats(i, -1)} aria-label={`${SOORT_LABEL[item.soort].label} ${i + 1} omhoog`}>↑</button>
                <button type="button" style={kleineKnop} disabled={i === items.length - 1} onClick={() => verplaats(i, 1)} aria-label={`${SOORT_LABEL[item.soort].label} ${i + 1} omlaag`}>↓</button>
                <button type="button" style={kleineKnop} onClick={() => opslaanAlsSjabloon(item)}>Opslaan als sjabloon</button>
                <button
                  type="button"
                  onClick={() => zet(items.filter((_, j) => j !== i))}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--kleur-rood)', minWidth: 44, minHeight: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderRadius: 10 }}
                  aria-label={`${SOORT_LABEL[item.soort].label} ${i + 1} verwijderen`}
                >
                  <Icon name="trash" size={18} />
                </button>
              </>
            )}
          </div>
          <ItemVelden item={item} btwPct={btwPct} disabled={disabled} vasteSoort={!!soort} onUpdate={patch => updateItem(i, patch)} />
        </div>
      ))}
      {items.length === 0 && soort && (
        <div style={{ border: '1.5px dashed var(--kleur-lijn)', borderRadius: 14, padding: 16, textAlign: 'center', color: 'var(--kleur-gedempt)', fontSize: '.875rem', marginBottom: 10 }}>
          {soort === 'optie' ? 'Nog geen opties. Opties tellen niet mee in het totaal; de klant kan ze aanvinken.' : 'Nog geen uitgangspunten.'}
        </div>
      )}

      {melding && <div role="status" style={{ fontSize: '.8125rem', color: 'var(--kleur-gedempt)', margin: '6px 0' }}>{melding}</div>}

      {!disabled && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 4 }}>
          {(!soort || soort === 'uitgangspunt') && (
            <Knop soort="rustig" icoon={<Icon name="plus" size={16} />} onClick={() => zet([...items, { soort: 'uitgangspunt', titel: '', tekst: '', meerprijs: null }])}>
              Uitgangspunt
            </Knop>
          )}
          {(!soort || soort === 'optie') && (
            <Knop soort="rustig" icoon={<Icon name="plus" size={16} />} onClick={() => zet([...items, { soort: 'optie', titel: '', tekst: '', meerprijs: null }])}>
              Optie
            </Knop>
          )}
          <Keuzelijst
            aria-label="Sjabloon invoegen"
            value=""
            onChange={e => { const v = e.target.value; if (v === 'beheer') setBeheer(true); else if (v) voegSjabloonIn(Number(v)) }}
            style={{ width: 'auto', maxWidth: '100%', fontSize: '.9375rem' }}
          >
            <option value="">{laden ? 'Sjablonen laden…' : 'Sjabloon invoegen…'}</option>
            {sjablonen?.filter(s => !soort || s.soort === soort).map(s => (
              <option key={s.id} value={s.id}>{s.soort === 'optie' ? 'Optie' : 'Uitgangspunt'} · {s.titel}</option>
            ))}
            {sjablonen && sjablonen.length === 0 && <option disabled>Nog geen sjablonen</option>}
            <option value="beheer">Sjablonen beheren…</option>
          </Keuzelijst>
        </div>
      )}

      {beheer && !disabled && (
        <div style={{ marginTop: 14, borderTop: '1px solid var(--line)', paddingTop: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: '.72rem', fontWeight: 700, color: 'var(--text-soft)', textTransform: 'uppercase', letterSpacing: '.08em', flex: 1 }}>
              Sjablonen beheren
            </span>
            <button type="button" style={kleineKnop} onClick={() => { setBeheer(false); setBewerkId(null); setBewerk(null) }}>Sluiten</button>
          </div>
          {sjablonen === null && <div style={{ fontSize: '.8rem', color: 'var(--text-mute)' }}>Laden…</div>}
          {sjablonen?.length === 0 && (
            <div style={{ fontSize: '.8rem', color: 'var(--text-mute)' }}>Nog geen sjablonen. Gebruik &lsquo;Opslaan als sjabloon&rsquo; bij een item.</div>
          )}
          {sjablonen?.map(s => (
            <div key={s.id} style={{ marginBottom: 6, border: '1px solid var(--line)', borderRadius: 8, padding: '8px 10px', background: 'var(--surface)' }}>
              {bewerkId === s.id && bewerk ? (
                <>
                  <ItemVelden item={bewerk} btwPct={btwPct} onUpdate={patch => setBewerk({ ...bewerk, ...patch })} />
                  <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                    <Knop soort="primair" onClick={bewaarSjabloon}>Sjabloon opslaan</Knop>
                    <Knop soort="rustig" onClick={() => { setBewerkId(null); setBewerk(null) }}>Annuleren</Knop>
                  </div>
                </>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <Badge soort={s.soort} />
                  <span style={{ fontWeight: 600, fontSize: '.85rem', flex: '1 1 140px', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {s.titel}
                    {s.soort === 'optie' && s.meerprijs !== null && <span style={{ fontWeight: 400, color: 'var(--text-mute)' }}> · {formatEuro(s.meerprijs)} excl.</span>}
                  </span>
                  <button type="button" style={kleineKnop} onClick={() => { setBewerkId(s.id); setBewerk({ soort: s.soort, titel: s.titel, tekst: s.tekst, meerprijs: s.meerprijs }) }}>
                    <Icon name="edit" size={14} />
                  </button>
                  <button type="button" style={{ ...kleineKnop, color: '#dc2626' }} onClick={() => verwijderSjabloon(s)}>
                    <Icon name="trash" size={14} />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
