'use client'

import { useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import Icon from '@/components/Icon'
import {
  Kast, KastComponent, KastSoort, MAX_PER_RIJ, MAX_RIJEN, RIJ_MODULES, SOORTEN, SOORT_VOLGORDE, STARTINDELINGEN,
  automatischNummeren, formatPostcode, isGroep, maakComponent, rijBreedte, volgendNummer,
} from '@/lib/groepenkast'

type Doel = { rij: number; index: number }
type Sleep = { id: string; dx: number; dy: number; doel: Doel | null }

const KOP: React.CSSProperties = { fontSize: '.75rem', fontWeight: 700, color: 'var(--text-mute)', textTransform: 'uppercase', letterSpacing: 1 }

export default function GroepenverklaringClient({ klanten, klussen }: { klanten: any[]; klussen: any[] }) {
  const [form, setForm] = useState({
    klant_id: '', klus_id: '', adres: '', postcode: '', plaats: '',
    installatiedatum: new Date().toISOString().slice(0, 10),
    installateurNaam: 'Ahmed Öz',
    aansluiting: '1-fase', hoofdzekering: '25',
    opmerkingen: '',
  })
  const [kast, setKast] = useState<Kast>(() => STARTINDELINGEN[0].maak())
  const [genereren, setGenereren] = useState(false)

  const selectedKlant = klanten.find(k => k.id === Number(form.klant_id))
  const selectedKlus = klussen.find(k => k.id === Number(form.klus_id))

  async function genereerPDF() {
    setGenereren(true)
    try {
      const res = await fetch('/api/groepenverklaring', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ form, kast, klantNaam: selectedKlant?.naam, klusNaam: selectedKlus?.type_werk }),
      })
      if (!res.ok) throw new Error()
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `groepenverklaring-${selectedKlant?.naam?.replace(/\s/g, '-') ?? 'document'}.html`
      a.click()
      URL.revokeObjectURL(url)
    } catch {
      alert('Genereren mislukt')
    }
    setGenereren(false)
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 24 }}>
        <h1 className="page-title">Groepenverklaring</h1>
        <button className="btn btn-primary" onClick={genereerPDF} disabled={genereren}>
          <Icon name="download" size={18} />
          {genereren ? 'Genereren...' : 'Download document'}
        </button>
      </div>

      <div className="gk-layout">
        {/* Projectgegevens */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
          <div className="card">
            <div style={{ ...KOP, marginBottom: 16 }}>Projectgegevens</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label className="form-label">Klant</label>
                <select className="form-ctrl" value={form.klant_id} onChange={e => {
                  const klant = klanten.find(k => k.id === Number(e.target.value))
                  setForm(f => ({ ...f, klant_id: e.target.value, klus_id: '', adres: klant?.locatie ?? '', plaats: 'Culemborg' }))
                }}>
                  <option value="">— Kies klant —</option>
                  {klanten.map(k => <option key={k.id} value={k.id}>{k.naam}</option>)}
                </select>
              </div>
              {form.klant_id && (
                <div>
                  <label className="form-label">Klus</label>
                  <select className="form-ctrl" value={form.klus_id} onChange={e => setForm(f => ({ ...f, klus_id: e.target.value }))}>
                    <option value="">— Kies klus —</option>
                    {klussen.filter(k => k.klant_id === Number(form.klant_id)).map(k => (
                      <option key={k.id} value={k.id}>{k.type_werk || `Klus #${k.id}`}</option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="form-label">Adres installatie</label>
                <input className="form-ctrl" value={form.adres} onChange={e => setForm(f => ({ ...f, adres: e.target.value }))} placeholder="Straat + huisnummer" />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 8 }}>
                <div>
                  <label className="form-label">Postcode</label>
                  <input className="form-ctrl" value={form.postcode} placeholder="4111 AA"
                    onChange={e => setForm(f => ({ ...f, postcode: e.target.value }))}
                    onBlur={() => setForm(f => ({ ...f, postcode: formatPostcode(f.postcode) }))} />
                </div>
                <div>
                  <label className="form-label">Plaats</label>
                  <input className="form-ctrl" value={form.plaats} onChange={e => setForm(f => ({ ...f, plaats: e.target.value }))} placeholder="Culemborg" />
                </div>
              </div>
              <div>
                <label className="form-label">Installateur</label>
                <input className="form-ctrl" list="gk-installateurs" value={form.installateurNaam} maxLength={80}
                  onChange={e => setForm(f => ({ ...f, installateurNaam: e.target.value }))} placeholder="Naam installateur" />
                <datalist id="gk-installateurs"><option value="Ahmed Öz" /></datalist>
              </div>
              <div>
                <label className="form-label">Installatiedatum</label>
                <input className="form-ctrl" type="date" value={form.installatiedatum} onChange={e => setForm(f => ({ ...f, installatiedatum: e.target.value }))} />
              </div>
            </div>
          </div>

          <div className="card">
            <div style={{ ...KOP, marginBottom: 16 }}>Installatie details</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label className="form-label">Aansluiting</label>
                  <select className="form-ctrl" value={form.aansluiting} onChange={e => setForm(f => ({ ...f, aansluiting: e.target.value }))}>
                    <option>1-fase</option>
                    <option>3-fase</option>
                  </select>
                </div>
                <div>
                  <label className="form-label">Hoofdzekering (A)</label>
                  <select className="form-ctrl" value={form.hoofdzekering} onChange={e => setForm(f => ({ ...f, hoofdzekering: e.target.value }))}>
                    {['16', '25', '35', '40', '50', '63', '80'].map(a => <option key={a}>{a}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="form-label">Opmerkingen</label>
                <textarea className="form-ctrl" rows={3} value={form.opmerkingen} onChange={e => setForm(f => ({ ...f, opmerkingen: e.target.value }))} placeholder="Bijzonderheden, afwijkingen..." />
              </div>
            </div>
          </div>
        </div>

        {/* Groepenkast */}
        <KastEditor kast={kast} setKast={setKast} onAansluiting={a => setForm(f => ({ ...f, aansluiting: a }))} />
      </div>
    </div>
  )
}

function KastEditor({ kast, setKast, onAansluiting }: {
  kast: Kast
  setKast: React.Dispatch<React.SetStateAction<Kast>>
  onAansluiting: (a: string) => void
}) {
  const [selId, setSelId] = useState<string | null>(null)
  const [actieveRij, setActieveRij] = useState(0)
  const [sleep, setSleep] = useState<Sleep | null>(null)
  const kastRef = useRef<HTMLDivElement>(null)
  const start = useRef<{ id: string; x: number; y: number; actief: boolean } | null>(null)

  const alle = kast.flat()
  const sel = alle.find(c => c.id === selId) ?? null
  const eenheden = Math.max(RIJ_MODULES, ...kast.map(rijBreedte))
  const rijIndex = Math.min(actieveRij, Math.max(0, kast.length - 1))
  const aantalGroepen = alle.filter(c => isGroep(c.soort)).length

  function kies(id: string) {
    setSelId(id)
    const r = kast.findIndex(rij => rij.some(c => c.id === id))
    if (r >= 0) setActieveRij(r)
  }

  function wijzig(id: string, patch: Partial<KastComponent>) {
    setKast(k => k.map(rij => rij.map(c => (c.id === id ? { ...c, ...patch } : c))))
  }

  function wijzigSoort(c: KastComponent, soort: KastSoort) {
    const standaardWaarde = c.waarde === '' || c.waarde === SOORTEN[c.soort].waarde
    wijzig(c.id, {
      soort,
      waarde: standaardWaarde ? SOORTEN[soort].waarde : c.waarde,
      nummer: soort === 'leeg' ? '' : c.nummer || volgendNummer(kast, soort),
    })
  }

  function voegToe(soort: KastSoort) {
    if (kast.length === 0) { const c = maakComponent(soort, { nummer: volgendNummer(kast, soort) }); setKast([[c]]); setSelId(c.id); return }
    if (kast[rijIndex].length >= MAX_PER_RIJ) return
    const c = maakComponent(soort, { nummer: volgendNummer(kast, soort) })
    setKast(k => k.map((rij, r) => (r === rijIndex ? [...rij, c] : rij)))
    setSelId(c.id)
  }

  function verwijder(id: string) {
    setKast(k => k.map(rij => rij.filter(c => c.id !== id)))
    setSelId(null)
  }

  function voegRijToe() {
    if (kast.length >= MAX_RIJEN) return
    setKast(k => [...k, []])
    setActieveRij(kast.length)
  }

  function verwijderRij(r: number) {
    if (kast[r].length > 0 && !confirm(`Rij ${r + 1} met ${kast[r].length} componenten verwijderen?`)) return
    setKast(k => k.filter((_, i) => i !== r))
    setSelId(null)
    setActieveRij(Math.max(0, r - 1))
  }

  function verplaats(id: string, doel: Doel) {
    setKast(k => {
      const comp = k.flat().find(c => c.id === id)
      if (!comp || !k[doel.rij]) return k
      const zonder = k.map(rij => rij.filter(c => c.id !== id))
      return zonder.map((rij, r) => (r === doel.rij ? [...rij.slice(0, doel.index), comp, ...rij.slice(doel.index)] : rij))
    })
    setActieveRij(doel.rij)
  }

  // Eén plek naar links/rechts; aan het eind van de rij door naar de vorige/volgende rij
  function schuif(id: string, richting: -1 | 1) {
    const r = kast.findIndex(rij => rij.some(c => c.id === id))
    if (r < 0) return
    const i = kast[r].findIndex(c => c.id === id)
    const nieuw = i + richting
    if (nieuw >= 0 && nieuw < kast[r].length) verplaats(id, { rij: r, index: nieuw })
    else if (richting === -1 && r > 0) verplaats(id, { rij: r - 1, index: kast[r - 1].length })
    else if (richting === 1 && r < kast.length - 1) verplaats(id, { rij: r + 1, index: 0 })
  }

  function volgende() {
    // Vanaf een groep door naar de volgende groep (aardlekken overslaan): zo vul je snel alle omschrijvingen in
    const vanGroep = !!sel && isGroep(sel.soort)
    const invulbaar = alle.filter(c => (vanGroep ? isGroep(c.soort) : c.soort !== 'leeg'))
    const i = invulbaar.findIndex(c => c.id === selId)
    const naar = invulbaar[(i + 1) % invulbaar.length]
    if (naar) kies(naar.id)
  }

  function kiesStart(id: string) {
    const start = STARTINDELINGEN.find(s => s.id === id)
    if (!start) return
    if (alle.length > 0 && !confirm('De huidige indeling wordt vervangen. Doorgaan?')) return
    setKast(start.maak())
    setSelId(null)
    setActieveRij(0)
    if (start.id !== 'leeg') onAansluiting(start.aansluiting)
  }

  // ── Slepen (muis en vinger) met pointer events ──
  function bepaalDoel(x: number, y: number): Doel | null {
    const rijen = Array.from(kastRef.current?.querySelectorAll<HTMLElement>('[data-rij]') ?? [])
    if (rijen.length === 0) return null
    let beste = 0, afstand = Infinity
    rijen.forEach((el, r) => {
      const b = el.getBoundingClientRect()
      const d = y < b.top ? b.top - y : y > b.bottom ? y - b.bottom : 0
      if (d < afstand) { afstand = d; beste = r }
    })
    const comps = Array.from(rijen[beste].querySelectorAll<HTMLElement>('[data-comp]:not([data-sleep])'))
    const index = comps.filter(el => { const b = el.getBoundingClientRect(); return b.left + b.width / 2 < x }).length
    return { rij: beste, index }
  }

  function onPointerDown(e: ReactPointerEvent<HTMLButtonElement>, id: string) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    start.current = { id, x: e.clientX, y: e.clientY, actief: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  function onPointerMove(e: ReactPointerEvent<HTMLButtonElement>) {
    const s = start.current
    if (!s) return
    const dx = e.clientX - s.x, dy = e.clientY - s.y
    if (!s.actief && Math.hypot(dx, dy) < 6) return
    s.actief = true
    setSleep({ id: s.id, dx, dy, doel: bepaalDoel(e.clientX, e.clientY) })
  }

  function onPointerUp(e: ReactPointerEvent<HTMLButtonElement>) {
    const s = start.current
    start.current = null
    if (!s?.actief) return
    const doel = bepaalDoel(e.clientX, e.clientY)
    if (doel) verplaats(s.id, doel)
    setSleep(null)
  }

  function onPointerCancel() {
    start.current = null
    setSleep(null)
  }

  const marker = <span className="gk-marker" aria-hidden="true" />

  return (
    <div className="card" style={{ minWidth: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 6 }}>
        <div style={KOP}>Groepenkast ({aantalGroepen} {aantalGroepen === 1 ? 'groep' : 'groepen'})</div>
        <select className="form-ctrl" style={{ width: 'auto', maxWidth: '100%' }} value="" onChange={e => kiesStart(e.target.value)} aria-label="Startindeling kiezen">
          <option value="">Startindeling kiezen…</option>
          {STARTINDELINGEN.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </div>
      <p style={{ fontSize: '.78rem', color: 'var(--text-mute)', margin: '0 0 12px' }}>
        Tik op een component om het in te vullen. Sleep om te verplaatsen.
      </p>

      <div className="gk-kast" ref={kastRef}>
        {kast.map((rij, r) => {
          const breedte = rijBreedte(rij)
          let plek = 0 // positie in de rij zonder het gesleepte component
          return (
            <div key={r}>
              <div className="gk-rij-kop">
                <button type="button" className="gk-rij-naam" onClick={() => setActieveRij(r)} aria-pressed={r === rijIndex}>
                  Rij {r + 1} · {breedte}/{RIJ_MODULES} modules
                  {breedte > RIJ_MODULES && <span className="gk-vol"> — voller dan een standaardrail</span>}
                </button>
                <button type="button" className="gk-rij-x" onClick={() => verwijderRij(r)} aria-label={`Rij ${r + 1} verwijderen`} title="Rij verwijderen">
                  <Icon name="x" size={14} />
                </button>
              </div>
              <div className={`gk-rij${r === rijIndex ? ' actief' : ''}`} data-rij onClick={() => setActieveRij(r)}>
                {rij.map(c => {
                  const gesleept = sleep?.id === c.id
                  const toonMarker = !gesleept && sleep?.doel?.rij === r && sleep.doel.index === plek
                  if (!gesleept) plek += 1
                  return (
                    <span key={c.id} style={{ display: 'contents' }}>
                      {toonMarker && marker}
                      <button
                        type="button"
                        data-comp
                        data-sleep={gesleept ? '' : undefined}
                        className={`gk-comp gk-${c.soort}${selId === c.id ? ' gekozen' : ''}${gesleept ? ' sleept' : ''}`}
                        style={{
                          flexBasis: `${(SOORTEN[c.soort].breedte / eenheden) * 100}%`,
                          transform: gesleept ? `translate(${sleep!.dx}px, ${sleep!.dy}px)` : undefined,
                        }}
                        aria-label={`${SOORTEN[c.soort].label} ${c.nummer}${c.omschrijving ? `, ${c.omschrijving}` : ''}`}
                        aria-pressed={selId === c.id}
                        onClick={e => { e.stopPropagation(); kies(c.id) }}
                        onPointerDown={e => onPointerDown(e, c.id)}
                        onPointerMove={onPointerMove}
                        onPointerUp={onPointerUp}
                        onPointerCancel={onPointerCancel}
                      >
                        <span className="gk-comp-in">
                          <span className="gk-band">{c.soort === 'leeg' ? '' : SOORTEN[c.soort].kort}</span>
                          <span className="gk-nr">{c.nummer}</span>
                          <span className="gk-waarde">{c.waarde}</span>
                          {c.soort !== 'leeg' && <span className="gk-hendel" />}
                        </span>
                      </button>
                    </span>
                  )
                })}
                {sleep?.doel?.rij === r && sleep.doel.index === plek && marker}
                {rij.length === 0 && !sleep && <span className="gk-rij-leeg">Lege rij — voeg hieronder componenten toe</span>}
              </div>
            </div>
          )
        })}
        {kast.length === 0 && <div className="gk-rij-leeg" style={{ position: 'static', padding: 16 }}>Nog geen rijen. Voeg een rij toe of kies een startindeling.</div>}
        {kast.length < MAX_RIJEN && (
          <button type="button" className="gk-rij-erbij" onClick={voegRijToe}>
            <Icon name="plus" size={16} />Rij toevoegen
          </button>
        )}
      </div>

      {/* Gekozen component invullen */}
      {sel && (
        <div className="gk-bewerk" onKeyDown={e => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') { e.preventDefault(); volgende() } }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <div style={{ fontWeight: 700, color: 'var(--navy)', fontSize: '.88rem' }}>
              {SOORTEN[sel.soort].label}{sel.nummer ? ` ${sel.nummer}` : ''}
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelId(null)} aria-label="Sluiten"><Icon name="x" size={14} /></button>
          </div>
          <div className="gk-bewerk-grid">
            {sel.soort !== 'leeg' && (
              <>
                <div>
                  <label className="form-label">Nummer</label>
                  <input className="form-ctrl" value={sel.nummer} maxLength={6} onChange={e => wijzig(sel.id, { nummer: e.target.value })} placeholder="1" />
                </div>
                <div>
                  <label className="form-label">Waarde</label>
                  <input className="form-ctrl" value={sel.waarde} maxLength={40} onChange={e => wijzig(sel.id, { waarde: e.target.value })} placeholder="B16" />
                </div>
                <div className="gk-breed">
                  <label className="form-label">Omschrijving</label>
                  <input className="form-ctrl" value={sel.omschrijving} maxLength={120} enterKeyHint="next"
                    onChange={e => wijzig(sel.id, { omschrijving: e.target.value })} placeholder="Bijv. Keuken, badkamer" />
                </div>
              </>
            )}
            <div className="gk-breed">
              <label className="form-label">Soort</label>
              <select className="form-ctrl" value={sel.soort} onChange={e => wijzigSoort(sel, e.target.value as KastSoort)}>
                {SOORT_VOLGORDE.map(s => <option key={s} value={s}>{SOORTEN[s].label}</option>)}
              </select>
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => schuif(sel.id, -1)} aria-label="Naar links"><Icon name="arrow-left" size={14} /></button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => schuif(sel.id, 1)} aria-label="Naar rechts"><Icon name="arrow-right" size={14} /></button>
            {sel.soort !== 'leeg' && (
              <button type="button" className="btn btn-primary btn-sm" onClick={volgende}>Volgende<Icon name="chevron-right" size={14} /></button>
            )}
            <button type="button" className="btn btn-danger-outline btn-sm" style={{ marginLeft: 'auto' }} onClick={() => verwijder(sel.id)}>
              <Icon name="trash" size={14} />Verwijderen
            </button>
          </div>
        </div>
      )}
      {/* Toevoegen */}
      <div style={{ marginTop: 12 }}>
        <div style={{ fontSize: '.72rem', fontWeight: 600, color: 'var(--text-mute)', marginBottom: 6 }}>
          Toevoegen aan rij {kast.length ? rijIndex + 1 : 1}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {SOORT_VOLGORDE.map(s => (
            <button key={s} type="button" className="btn btn-ghost btn-sm" onClick={() => voegToe(s)}>
              <Icon name="plus" size={14} />{SOORTEN[s].label}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setKast(k => automatischNummeren(k))}>
            <Icon name="refresh" size={14} />Automatisch nummeren
          </button>
        </div>
      </div>

    </div>
  )
}
