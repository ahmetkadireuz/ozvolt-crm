'use client'

import { useMemo, useState } from 'react'
import Icon from '@/components/Icon'
import {
  datumSleutel, formatDatumKort, formatTijd, formatWeekdagLang, formatWeekdagTijd, lokaalNaarDate,
  maandNaam, naarLokaalInput, plusDagen, weekdagMa0,
} from '@/lib/tijd'

export type AgendaItem = {
  id: number
  titel: string
  datum_start: string
  datum_eind: string | null
  notities: string | null
  status: string
  klant_id: number | null
  klus_id: number | null
  klant_naam: string | null
  klus_naam: string | null
  tijd_nl?: boolean
}

type Weergave = 'dag' | 'week' | 'maand'

const DAGEN = ['Ma', 'Di', 'Wo', 'Do', 'Vr', 'Za', 'Zo']
const STATUS_KLEUR: Record<string, string> = { gepland: '#3b82f6', voltooid: '#16a34a', geannuleerd: '#dc2626' }
const STATUS_LABEL: Record<string, string> = { gepland: 'Gepland', voltooid: 'Voltooid', geannuleerd: 'Geannuleerd' }
const DUREN = [
  { label: '30 min', min: 30 }, { label: '1 uur', min: 60 }, { label: '2 uur', min: 120 },
  { label: '4 uur', min: 240 }, { label: '8 uur', min: 480 },
]

type Form = {
  id: number | null
  titel: string
  datum: string      // JJJJ-MM-DD (Nederlandse dag)
  begin: string      // HH:mm
  eind: string       // HH:mm (leeg = geen eindtijd)
  einddatum: string  // alleen anders dan datum bij afspraken over meerdere dagen
  notities: string
  klant_id: string
  klus_id: string
  status: string
}

const LEEG_FORM: Form = { id: null, titel: '', datum: '', begin: '09:00', eind: '10:00', einddatum: '', notities: '', klant_id: '', klus_id: '', status: 'gepland' }

function plusMinuten(hhmm: string, min: number): string {
  const [u, m] = hhmm.split(':').map(Number)
  const t = Math.min(23 * 60 + 59, u * 60 + m + min)
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}

function maandStart(sleutel: string) { return sleutel.slice(0, 8) + '01' }
function weekStart(sleutel: string) { return plusDagen(sleutel, -weekdagMa0(sleutel)) }

/** Verwachte tijd na de eenmalige correctie: de opgeslagen UTC-klok was eigenlijk Nederlandse tijd. */
function naCorrectie(isoTijd: string): Date | null {
  return lokaalNaarDate(new Date(isoTijd).toISOString().slice(0, 16))
}

export default function AgendaClient({ items, klanten, klussen, vandaag, nu }: {
  items: AgendaItem[]
  klanten: any[]
  klussen: any[]
  vandaag: string
  nu: string
}) {
  const [weergave, setWeergave] = useState<Weergave>('maand')
  const [focus, setFocus] = useState(vandaag)
  const [lijst, setLijst] = useState<AgendaItem[]>(items)
  const [geselecteerd, setGeselecteerd] = useState<AgendaItem | null>(null)
  const [form, setForm] = useState<Form | null>(null)
  const [fout, setFout] = useState('')
  const [bezig, setBezig] = useState(false)

  // Afspraken per Nederlandse kalenderdag, gesorteerd op begintijd
  const perDag = useMemo(() => {
    const m = new Map<string, AgendaItem[]>()
    for (const i of [...lijst].sort((a, b) => a.datum_start.localeCompare(b.datum_start))) {
      const k = datumSleutel(i.datum_start)
      if (!m.has(k)) m.set(k, [])
      m.get(k)!.push(i)
    }
    return m
  }, [lijst])
  const opDag = (k: string) => perDag.get(k) ?? []

  // ── Navigatie ──
  function verschuif(richting: 1 | -1) {
    if (weergave === 'dag') setFocus(f => plusDagen(f, richting))
    else if (weergave === 'week') setFocus(f => plusDagen(f, 7 * richting))
    else {
      const [j, m] = focus.split('-').map(Number)
      const d = new Date(Date.UTC(j, m - 1 + richting, 1))
      setFocus(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`)
    }
  }

  const [fj, fm] = focus.split('-').map(Number)
  let titel = `${maandNaam(fm)} ${fj}`
  if (weergave === 'dag') titel = `${formatWeekdagLang(focus)} ${fj}`
  if (weergave === 'week') {
    const ws = weekStart(focus)
    titel = `${formatDatumKort(ws)} – ${formatDatumKort(plusDagen(ws, 6))}`
  }

  // ── Formulier ──
  function nieuw(datum: string, begin = '09:00') {
    setFout('')
    setGeselecteerd(null)
    setForm({ ...LEEG_FORM, datum, begin, eind: plusMinuten(begin, 60) })
  }

  function bewerk(i: AgendaItem) {
    setFout('')
    setGeselecteerd(null)
    const start = naarLokaalInput(i.datum_start)
    const eind = i.datum_eind ? naarLokaalInput(i.datum_eind) : ''
    setForm({
      id: i.id, titel: i.titel, datum: start.slice(0, 10), begin: start.slice(11, 16),
      eind: eind.slice(11, 16), einddatum: eind && eind.slice(0, 10) !== start.slice(0, 10) ? eind.slice(0, 10) : '',
      notities: i.notities ?? '', klant_id: i.klant_id ? String(i.klant_id) : '', klus_id: i.klus_id ? String(i.klus_id) : '',
      status: i.status || 'gepland',
    })
  }

  // Controle in de browser (de server controleert opnieuw)
  function controleer(f: Form): string {
    if (!f.titel.trim()) return 'Vul een titel in.'
    const start = lokaalNaarDate(f.datum, f.begin)
    if (!start) return 'Vul een geldige datum en begintijd in.'
    if (f.eind) {
      const eind = lokaalNaarDate(f.einddatum || f.datum, f.eind)
      if (!eind) return 'Vul een geldige eindtijd in.'
      if (eind.getTime() <= start.getTime()) return 'De eindtijd moet na de begintijd liggen.'
    }
    return ''
  }

  async function opslaan(e: React.FormEvent) {
    e.preventDefault()
    if (!form) return
    const f = controleer(form)
    if (f) { setFout(f); return }
    setBezig(true)
    setFout('')
    try {
      const body = {
        titel: form.titel,
        // Nederlandse wandkloktijd; de server zet dit om met lib/tijd.ts
        datum_start: `${form.datum}T${form.begin}`,
        datum_eind: form.eind ? `${form.einddatum || form.datum}T${form.eind}` : '',
        notities: form.notities, klant_id: form.klant_id, klus_id: form.klus_id, status: form.status,
      }
      const res = await fetch(form.id ? `/api/agenda/${form.id}` : '/api/agenda', {
        method: form.id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.item) { setFout(data.error ?? 'Opslaan mislukt. Ben je nog ingelogd?'); return }
      const klant = klanten.find(k => k.id === Number(form.klant_id))
      const klus = klussen.find(k => k.id === Number(form.klus_id))
      const item: AgendaItem = {
        ...data.item,
        datum_start: new Date(data.item.datum_start).toISOString(),
        datum_eind: data.item.datum_eind ? new Date(data.item.datum_eind).toISOString() : null,
        klant_naam: klant?.naam ?? null, klus_naam: klus?.type_werk ?? null,
      }
      setLijst(prev => form.id ? prev.map(x => x.id === item.id ? item : x) : [...prev, item])
      setFocus(datumSleutel(item.datum_start))
      setForm(null)
    } finally {
      setBezig(false)
    }
  }

  async function verwijder(id: number) {
    if (!confirm('Afspraak verwijderen?')) return
    const res = await fetch(`/api/agenda/${id}`, { method: 'DELETE' })
    if (!res.ok) { alert('Verwijderen mislukt.'); return }
    setLijst(prev => prev.filter(i => i.id !== id))
    setGeselecteerd(null)
    setForm(null)
  }

  async function zetStatus(i: AgendaItem, status: string) {
    const res = await fetch(`/api/agenda/${i.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }),
    })
    if (!res.ok) { alert('Status wijzigen mislukt.'); return }
    setLijst(prev => prev.map(x => x.id === i.id ? { ...x, status } : x))
    setGeselecteerd(g => g && g.id === i.id ? { ...g, status } : g)
  }

  // ── Weergave-onderdelen ──
  const tijdLabel = (i: AgendaItem) => i.datum_eind ? `${formatTijd(i.datum_start)}–${formatTijd(i.datum_eind)}` : formatTijd(i.datum_start)

  const blokje = (i: AgendaItem, groot?: boolean) => (
    <button
      key={i.id}
      type="button"
      onClick={e => { e.stopPropagation(); setGeselecteerd(i) }}
      title={`${tijdLabel(i)} ${i.titel}`}
      style={{
        display: 'block', width: '100%', textAlign: 'left', border: 0, cursor: 'pointer', font: 'inherit',
        fontSize: groot ? '.82rem' : '.65rem', fontWeight: 600, padding: groot ? '6px 8px' : '2px 4px',
        borderRadius: groot ? 6 : 4, marginBottom: 2,
        background: STATUS_KLEUR[i.status] ?? '#6366f1', color: '#fff',
        whiteSpace: groot ? 'normal' : 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
        textDecoration: i.status === 'geannuleerd' ? 'line-through' : undefined,
      }}
    >
      <span style={{ opacity: .9 }}>{groot ? tijdLabel(i) : formatTijd(i.datum_start)}</span> {i.titel}
      {groot && (i.klant_naam || i.klus_naam) && (
        <div style={{ fontWeight: 500, opacity: .9, marginTop: 2 }}>
          {[i.klant_naam, i.klus_naam].filter(Boolean).join(' · ')}
        </div>
      )}
    </button>
  )

  function maandWeergave() {
    const start = maandStart(focus)
    const lead = weekdagMa0(start)
    const [j, m] = start.split('-').map(Number)
    const aantal = new Date(Date.UTC(j, m, 0)).getUTCDate()
    const dagen: (string | null)[] = Array(lead).fill(null)
    for (let d = 0; d < aantal; d++) dagen.push(plusDagen(start, d))
    return (
      <>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4, marginBottom: 4 }}>
          {DAGEN.map(d => <div key={d} style={{ textAlign: 'center', fontSize: '.72rem', fontWeight: 700, color: 'var(--text-soft)', padding: '4px 0' }}>{d}</div>)}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4 }}>
          {dagen.map((dag, idx) => {
            if (!dag) return <div key={`leeg-${idx}`} />
            const di = opDag(dag)
            const isVandaag = dag === vandaag
            return (
              <div key={dag} onClick={() => nieuw(dag)} style={{
                minHeight: 72, minWidth: 0, borderRadius: 8, padding: '6px 4px', cursor: 'pointer',
                background: isVandaag ? 'var(--accent-soft)' : 'var(--surface-mute)',
                border: isVandaag ? '2px solid var(--accent)' : '1px solid var(--line)',
              }}>
                <button type="button" onClick={e => { e.stopPropagation(); setFocus(dag); setWeergave('dag') }}
                  title="Dagweergave" style={{
                    border: 0, background: 'none', padding: 0, cursor: 'pointer', font: 'inherit',
                    fontSize: '.75rem', fontWeight: isVandaag ? 800 : 600, color: isVandaag ? 'var(--accent)' : 'var(--text)', marginBottom: 3,
                  }}>
                  {Number(dag.slice(8))}
                </button>
                {di.slice(0, 3).map(i => blokje(i))}
                {di.length > 3 && (
                  <button type="button" onClick={e => { e.stopPropagation(); setFocus(dag); setWeergave('dag') }}
                    style={{ border: 0, background: 'none', padding: 0, cursor: 'pointer', fontSize: '.6rem', color: 'var(--text-soft)' }}>
                    +{di.length - 3} meer
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </>
    )
  }

  function weekWeergave() {
    const ws = weekStart(focus)
    return (
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 6 }}>
        {Array.from({ length: 7 }, (_, n) => plusDagen(ws, n)).map((dag, n) => {
          const isVandaag = dag === vandaag
          return (
            <div key={dag} onClick={() => nieuw(dag)} style={{
              minHeight: 140, borderRadius: 8, padding: 8, cursor: 'pointer', minWidth: 0,
              background: isVandaag ? 'var(--accent-soft)' : 'var(--surface-mute)',
              border: isVandaag ? '2px solid var(--accent)' : '1px solid var(--line)',
            }}>
              <button type="button" onClick={e => { e.stopPropagation(); setFocus(dag); setWeergave('dag') }} style={{
                border: 0, background: 'none', padding: 0, marginBottom: 6, cursor: 'pointer', font: 'inherit',
                fontSize: '.78rem', fontWeight: 700, color: isVandaag ? 'var(--accent)' : 'var(--text)',
              }}>
                {DAGEN[n]} {Number(dag.slice(8))} {maandNaam(Number(dag.slice(5, 7))).slice(0, 3)}
              </button>
              {opDag(dag).map(i => blokje(i, true))}
            </div>
          )
        })}
      </div>
    )
  }

  function dagWeergave() {
    const di = opDag(focus)
    // Werkdag 07:00–19:00, plus uren waarin een afspraak buiten die tijd valt
    const uren = new Set<number>()
    for (let u = 7; u <= 19; u++) uren.add(u)
    for (const i of di) uren.add(Number(formatTijd(i.datum_start).slice(0, 2)))
    return (
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {Array.from(uren).sort((a, b) => a - b).map(u => {
          const hh = String(u).padStart(2, '0')
          const inUur = di.filter(i => formatTijd(i.datum_start).slice(0, 2) === hh)
          return (
            <div key={u} onClick={() => nieuw(focus, `${hh}:00`)} style={{
              display: 'grid', gridTemplateColumns: '52px 1fr', gap: 8, minHeight: 44, cursor: 'pointer',
              borderTop: '1px solid var(--line)', padding: '4px 0',
            }}>
              <div className="mono" style={{ fontSize: '.75rem', color: 'var(--text-soft)', paddingTop: 4 }}>{hh}:00</div>
              <div style={{ minWidth: 0 }}>{inUur.map(i => blokje(i, true))}</div>
            </div>
          )
        })}
      </div>
    )
  }

  const aankomend = lijst
    .filter(i => i.status === 'gepland' && (i.datum_eind ?? i.datum_start) >= nu)
    .sort((a, b) => a.datum_start.localeCompare(b.datum_start))
    .slice(0, 10)

  const oud = lijst.filter(i => i.tijd_nl === false)

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 24 }}>
        <h1 className="page-title">Agenda</h1>
        <button className="btn btn-primary" onClick={() => nieuw(weergave === 'maand' && focus.slice(0, 7) === vandaag.slice(0, 7) ? vandaag : focus)}>
          <Icon name="plus" size={18} />
          Nieuwe afspraak
        </button>
      </div>

      {oud.length > 0 && <TijdCorrectie oud={oud} />}

      <div className="card" style={{ marginBottom: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button className="btn btn-ghost btn-sm" onClick={() => verschuif(-1)} aria-label="Vorige"><Icon name="chevron-left" size={20} /></button>
            <button className="btn btn-ghost btn-sm" onClick={() => setFocus(vandaag)}>Vandaag</button>
            <button className="btn btn-ghost btn-sm" onClick={() => verschuif(1)} aria-label="Volgende"><Icon name="chevron-right" size={20} /></button>
          </div>
          <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: 'var(--text)' }}>{titel.charAt(0).toUpperCase() + titel.slice(1)}</h2>
          <div className="seg" role="group" aria-label="Weergave" style={{ ['--kol' as string]: 3, minWidth: 210 }}>
            {(['dag', 'week', 'maand'] as Weergave[]).map(w => (
              <button key={w} type="button" className="seg-knop" aria-pressed={weergave === w} onClick={() => setWeergave(w)}>
                {w[0].toUpperCase() + w.slice(1)}
              </button>
            ))}
          </div>
        </div>
        {weergave === 'maand' && maandWeergave()}
        {weergave === 'week' && weekWeergave()}
        {weergave === 'dag' && dagWeergave()}
      </div>

      <div className="card">
        <h3 style={{ margin: '0 0 16px', fontSize: '.85rem', fontWeight: 700, color: 'var(--text-mute)', textTransform: 'uppercase', letterSpacing: '1px' }}>
          Aankomende afspraken
        </h3>
        {aankomend.length === 0 ? (
          <p style={{ color: 'var(--text-soft)', fontSize: '.9rem', margin: 0 }}>Geen aankomende afspraken.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {aankomend.map(item => (
              <div key={item.id} className="card" style={{ margin: 0, padding: '12px 16px', cursor: 'pointer', border: '1px solid var(--line)' }}
                onClick={() => setGeselecteerd(item)}>
                <div style={{ fontWeight: 700, color: 'var(--text)', marginBottom: 4 }}>{item.titel}</div>
                <div style={{ fontSize: '.8rem', color: 'var(--text-mute)' }}>
                  <Icon name="clock" size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                  {formatWeekdagTijd(item.datum_start)}{item.datum_eind && `–${formatTijd(item.datum_eind)}`}
                </div>
                {(item.klant_naam || item.klus_naam) && (
                  <div style={{ fontSize: '.8rem', color: 'var(--text-soft)', marginTop: 4 }}>
                    {item.klant_naam && <span>👤 {item.klant_naam}</span>}
                    {item.klus_naam && <span style={{ marginLeft: 8 }}>🔧 {item.klus_naam}</span>}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Detailpaneel */}
      {geselecteerd && (
        <Modal onSluit={() => setGeselecteerd(null)}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 16 }}>
            <h3 style={{ margin: 0, color: 'var(--text)' }}>{geselecteerd.titel}</h3>
            <button className="btn btn-ghost btn-sm" onClick={() => setGeselecteerd(null)} aria-label="Sluiten">✕</button>
          </div>
          <p style={{ fontSize: '.85rem', color: 'var(--text-mute)', margin: '0 0 8px' }}>
            <Icon name="clock" size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            {formatWeekdagTijd(geselecteerd.datum_start)}
            {geselecteerd.datum_eind && (datumSleutel(geselecteerd.datum_eind) === datumSleutel(geselecteerd.datum_start)
              ? ` – ${formatTijd(geselecteerd.datum_eind)}`
              : ` → ${formatWeekdagTijd(geselecteerd.datum_eind)}`)}
          </p>
          {geselecteerd.klant_naam && <p style={{ fontSize: '.85rem', color: 'var(--text-mute)', margin: '0 0 8px' }}>👤 {geselecteerd.klant_naam}</p>}
          {geselecteerd.klus_naam && <p style={{ fontSize: '.85rem', color: 'var(--text-mute)', margin: '0 0 8px' }}>🔧 {geselecteerd.klus_naam}</p>}
          {geselecteerd.notities && <p style={{ fontSize: '.85rem', color: 'var(--text-2)', margin: '0 0 16px', whiteSpace: 'pre-wrap' }}>{geselecteerd.notities}</p>}
          <div className="seg" role="group" aria-label="Status" style={{ ['--kol' as string]: 3, margin: '12px 0 16px' }}>
            {Object.keys(STATUS_LABEL).map(s => (
              <button key={s} type="button" className="seg-knop" aria-pressed={geselecteerd.status === s}
                disabled={geselecteerd.status === s} onClick={() => zetStatus(geselecteerd, s)}>
                {STATUS_LABEL[s]}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between' }}>
            <button className="btn btn-danger btn-sm" onClick={() => verwijder(geselecteerd.id)}>Verwijderen</button>
            <button className="btn btn-primary btn-sm" onClick={() => bewerk(geselecteerd)}>Bewerken / verplaatsen</button>
          </div>
        </Modal>
      )}

      {/* Formulier: nieuw en bewerken */}
      {form && (
        <Modal onSluit={() => setForm(null)} breed>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 20 }}>
            <h3 style={{ margin: 0, color: 'var(--text)' }}>{form.id ? 'Afspraak bewerken' : 'Nieuwe afspraak'}</h3>
            <button className="btn btn-ghost btn-sm" onClick={() => setForm(null)} aria-label="Sluiten">✕</button>
          </div>
          <form onSubmit={opslaan} style={{ display: 'flex', flexDirection: 'column', gap: 14 }} noValidate>
            {fout && <div className="alert alert-err" role="alert" style={{ margin: 0 }}>{fout}</div>}
            <div>
              <label className="form-label">Titel *</label>
              <input className="form-ctrl" required value={form.titel} onChange={e => setForm({ ...form, titel: e.target.value })} placeholder="Bijv. Klantbezoek, Installatie..." />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 12 }}>
              <div>
                <label className="form-label">Datum *</label>
                <input className="form-ctrl" type="date" required value={form.datum} onChange={e => setForm({ ...form, datum: e.target.value })} />
              </div>
              <div>
                <label className="form-label">Begintijd *</label>
                <input className="form-ctrl" type="time" required value={form.begin} onChange={e => {
                  // Duur behouden bij verplaatsen van de begintijd
                  const oud = lokaalNaarDate(form.datum, form.begin)
                  const eind = form.eind ? lokaalNaarDate(form.einddatum || form.datum, form.eind) : null
                  const duur = oud && eind ? Math.round((eind.getTime() - oud.getTime()) / 60000) : null
                  setForm({ ...form, begin: e.target.value, eind: duur && duur > 0 && !form.einddatum && e.target.value ? plusMinuten(e.target.value, duur) : form.eind })
                }} />
              </div>
              <div>
                <label className="form-label">Eindtijd</label>
                <input className="form-ctrl" type="time" value={form.eind} onChange={e => setForm({ ...form, eind: e.target.value })} />
              </div>
            </div>
            {form.einddatum && (
              <div>
                <label className="form-label">Einddatum (afspraak over meerdere dagen)</label>
                <input className="form-ctrl" type="date" value={form.einddatum} onChange={e => setForm({ ...form, einddatum: e.target.value })} />
              </div>
            )}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: '.78rem', color: 'var(--text-soft)' }}>Duur:</span>
              {DUREN.map(d => (
                <button key={d.min} type="button" className="filter-tab" onClick={() => setForm({ ...form, einddatum: '', eind: plusMinuten(form.begin || '09:00', d.min) })}>
                  {d.label}
                </button>
              ))}
            </div>
            <div>
              <label className="form-label">Klant</label>
              <select className="form-ctrl" value={form.klant_id} onChange={e => setForm({ ...form, klant_id: e.target.value, klus_id: '' })}>
                <option value="">— Geen klant —</option>
                {klanten.map(k => <option key={k.id} value={k.id}>{k.naam}</option>)}
              </select>
            </div>
            {form.klant_id && (
              <div>
                <label className="form-label">Project</label>
                <select className="form-ctrl" value={form.klus_id} onChange={e => setForm({ ...form, klus_id: e.target.value })}>
                  <option value="">— Geen project —</option>
                  {klussen.filter(k => k.klant_id === Number(form.klant_id)).map(k => (
                    <option key={k.id} value={k.id}>{k.type_werk || `Project #${k.id}`}</option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="form-label">Omschrijving / notities</label>
              <textarea className="form-ctrl" rows={3} value={form.notities} onChange={e => setForm({ ...form, notities: e.target.value })} />
            </div>
            {form.id && (
              <div>
                <label className="form-label">Status</label>
                <select className="form-ctrl" value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>
                  {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
            )}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <div>
                {form.id && <button type="button" className="btn btn-danger" onClick={() => verwijder(form.id!)}>Verwijderen</button>}
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="button" className="btn btn-ghost" onClick={() => setForm(null)}>Annuleren</button>
                <button type="submit" className="btn btn-primary" disabled={bezig}>{bezig ? 'Opslaan...' : 'Opslaan'}</button>
              </div>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}

function Modal({ children, onSluit, breed }: { children: React.ReactNode; onSluit: () => void; breed?: boolean }) {
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.5)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
      onClick={onSluit}>
      <div className="card" style={{ width: breed ? 480 : 400, maxWidth: '100%', margin: 0, maxHeight: '90vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
        {children}
      </div>
    </div>
  )
}

/**
 * Eenmalige correctie voor afspraken die vóór de tijdzone-fix zijn opgeslagen (een uur te laat
 * getoond, in de zomertijd twee uur). Draait alleen na een klik; per afspraak aan/uit te zetten.
 */
function TijdCorrectie({ oud }: { oud: AgendaItem[] }) {
  const [open, setOpen] = useState(false)
  const [aan, setAan] = useState<Set<number>>(() => new Set(oud.map(i => i.id)))
  const [bezig, setBezig] = useState(false)
  const [melding, setMelding] = useState('')

  async function uitvoeren() {
    const corrigeer = oud.filter(i => aan.has(i.id)).map(i => i.id)
    const goed = oud.filter(i => !aan.has(i.id)).map(i => i.id)
    if (!confirm(`${corrigeer.length} afspraak/afspraken terugzetten naar de juiste tijd${goed.length ? ` en ${goed.length} ongewijzigd als goed markeren` : ''}?`)) return
    setBezig(true)
    try {
      const res = await fetch('/api/agenda/tijdcorrectie', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ corrigeer, goed }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) { setMelding(data.error ?? 'Correctie mislukt.'); return }
      setMelding(`${data.gecorrigeerd} gecorrigeerd, ${data.goed} als goed gemarkeerd.`)
      setTimeout(() => location.reload(), 800)
    } finally {
      setBezig(false)
    }
  }

  return (
    <div className="alert alert-warn" style={{ marginBottom: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <span>
          <strong>{oud.length} oude afspraak{oud.length === 1 ? '' : 'en'}</strong> {oud.length === 1 ? 'is' : 'zijn'} opgeslagen vóór de tijdzone-fix
          en {oud.length === 1 ? 'staat' : 'staan'} waarschijnlijk een uur te laat (zomertijd: twee uur).
        </span>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpen(o => !o)}>{open ? 'Verbergen' : 'Bekijken en corrigeren'}</button>
      </div>
      {open && (
        <div style={{ marginTop: 12 }}>
          <p style={{ margin: '0 0 8px' }}>
            Vink uit wat al goed staat (bijvoorbeeld als je de tijd eerder met de hand hebt aangepast). Afgevinkte afspraken
            worden teruggezet naar de tijd die je destijds hebt ingevoerd. Dit gebeurt één keer; nogmaals uitvoeren verandert niets.
          </p>
          <div className="table-wrap">
            <table className="data-table" style={{ width: '100%' }}>
              <thead><tr><th></th><th>Afspraak</th><th>Nu getoond</th><th>Na correctie</th></tr></thead>
              <tbody>
                {oud.map(i => (
                  <tr key={i.id}>
                    <td><input type="checkbox" checked={aan.has(i.id)} aria-label={`Corrigeer ${i.titel}`} onChange={e => {
                      const s = new Set(aan)
                      if (e.target.checked) s.add(i.id); else s.delete(i.id)
                      setAan(s)
                    }} /></td>
                    <td>{i.titel}</td>
                    <td>{formatWeekdagTijd(i.datum_start)}</td>
                    <td>{aan.has(i.id) ? formatWeekdagTijd(naCorrectie(i.datum_start)) : 'blijft zo'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 10, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary btn-sm" disabled={bezig} onClick={uitvoeren}>
              {bezig ? 'Bezig...' : 'Correctie uitvoeren'}
            </button>
            {melding && <span>{melding}</span>}
          </div>
        </div>
      )}
    </div>
  )
}
