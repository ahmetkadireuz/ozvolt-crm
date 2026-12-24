'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Icon from '@/components/Icon'
import { formatDagMaand, formatDagMaandTijd } from '@/lib/tijd'
import type { ProjectSoort } from '@/lib/project-dossier'
import type { Vast } from '@/lib/schouwing-offerte'
import SchouwingVast from './SchouwingVast'

/* ============================================================
   Projectdossier (intern): stappenbalk, schouwing met foto's en
   aantekeningen, oplevering-checklist. Niets hiervan komt in het
   klantportaal.
   ============================================================ */

type StapWeergave = { sleutel: string; label: string; gedaan: boolean; handmatig: boolean; huidig: boolean; uitleg: string }

async function patchDossier(klusId: number, body: unknown) {
  const res = await fetch(`/api/klussen/${klusId}/dossier`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  if (!res.ok) {
    const d = await res.json().catch(() => ({}))
    throw new Error(d.error ?? 'Opslaan mislukt')
  }
}

const datumKort = (iso: string) => formatDagMaand(iso)
const datumTijd = (iso: string) => formatDagMaandTijd(iso)

/* ---------- Stappenbalk ---------- */

export function Stappenbalk({ klusId, stappen }: { klusId: number; stappen: StapWeergave[] }) {
  const router = useRouter()
  const [bezig, setBezig] = useState<string | null>(null)

  async function wissel(s: StapWeergave) {
    if (!s.handmatig) return
    setBezig(s.sleutel)
    try { await patchDossier(klusId, { stap: s.sleutel, gedaan: !s.gedaan }); router.refresh() }
    catch (e: any) { alert(e.message) }
    finally { setBezig(null) }
  }

  return (
    <section aria-label="Stappen" className="zk pd-stappen">
      <ol>
        {stappen.map(s => {
          const kleur = s.gedaan ? 'var(--green)' : s.huidig ? 'var(--accent)' : 'var(--line)'
          const inhoud = (
            <>
              <span className="pd-stap-balk" style={{ background: kleur }} />
              <span className="pd-stap-label" style={{ color: s.huidig ? 'var(--accent)' : s.gedaan ? 'var(--text)' : 'var(--text-mute)', fontWeight: s.huidig ? 700 : s.gedaan ? 600 : 500 }}>
                {s.gedaan ? '✓ ' : ''}{s.label}
              </span>
            </>
          )
          return (
            <li key={s.sleutel} title={s.uitleg}>
              {s.handmatig ? (
                <button type="button" className="pd-stap-knop" onClick={() => wissel(s)} disabled={bezig === s.sleutel}
                  aria-pressed={s.gedaan} aria-label={`${s.label}: ${s.gedaan ? 'gedaan, klik om terug te zetten' : 'klik om af te vinken'}`}>
                  {inhoud}
                </button>
              ) : <div className="pd-stap-knop">{inhoud}</div>}
            </li>
          )
        })}
      </ol>
      <div className="zk-uitleg" style={{ marginTop: 6 }}>Inkoop, installatie en nazorg vink je af door erop te tikken; de andere stappen volgen vanzelf.</div>
    </section>
  )
}

/* ---------- Schouwing + foto's + aantekeningen ---------- */

type Veld = { sleutel: string; label: string; placeholder?: string }
type Foto = { url: string; titel: string; op: string }
type Aantekening = { id: number; tekst: string; aangemaakt_op: string }

export function SchouwingKaart({ klusId, soort, vast, velden, waarden, schouwingOp, fotos, aantekeningen, oudeNotities }: {
  klusId: number; soort: ProjectSoort; vast: Vast; velden: Veld[]; waarden: Record<string, string>; schouwingOp: string | null
  fotos: Foto[]; aantekeningen: Aantekening[]; oudeNotities: string | null
}) {
  const router = useRouter()
  const [vals, setVals] = useState<Record<string, string>>(waarden)
  const bewaard = useRef<Record<string, string>>({ ...waarden })
  const [opgeslagen, setOpgeslagen] = useState<string | null>(null)
  const [fout, setFout] = useState('')

  async function bewaarVeld(sleutel: string) {
    if ((vals[sleutel] ?? '') === (bewaard.current[sleutel] ?? '')) return
    setFout('')
    try {
      await patchDossier(klusId, { schouwing: { [sleutel]: vals[sleutel] ?? '' } })
      bewaard.current[sleutel] = vals[sleutel] ?? ''
      setOpgeslagen(sleutel); setTimeout(() => setOpgeslagen(o => (o === sleutel ? null : o)), 2500)
    } catch (e: any) { setFout(e.message) }
  }

  async function wisselGedaan() {
    try { await patchDossier(klusId, { schouwing_gedaan: !schouwingOp }); router.refresh() }
    catch (e: any) { setFout(e.message) }
  }

  return (
    <section className="zk" aria-label="Schouwing" id="schouwing" style={{ scrollMarginTop: 16 }}>
      <div className="zk-kop">
        <span>Schouwing</span>
        {schouwingOp ? (
          <button type="button" onClick={wisselGedaan} className="vd-chip chip-groen"
            style={{ border: '1px solid currentColor', cursor: 'pointer', font: 'inherit', fontSize: '.74rem', fontWeight: 600 }}
            title="Klik om terug te zetten">
            ✓ Gedaan op {datumKort(schouwingOp)}
          </button>
        ) : (
          <button type="button" onClick={wisselGedaan} className="btn btn-ghost btn-sm"
            title="Nog niet gedaan — klik als de schouwing gedaan is">
            <Icon name="check" size={14} /> Markeer als gedaan
          </button>
        )}
      </div>
      {fout && <div className="alert alert-err" style={{ fontSize: '.8rem', padding: '6px 10px' }}>{fout}</div>}
      <SchouwingVast klusId={klusId} soort={soort} begin={vast} />

      <hr className="zk-scheiding" />
      <div className="pd-subkop"><span>Toelichting <small>· vrije tekst</small></span></div>
      <div className="pd-velden">
        {velden.map(v => (
          <label key={v.sleutel} className="pd-veld">
            <span>{v.label}{opgeslagen === v.sleutel && <em role="status" style={{ color: 'var(--green)' }}> ✓ Opgeslagen</em>}</span>
            <input className="form-ctrl" value={vals[v.sleutel] ?? ''} placeholder={v.placeholder}
              onChange={e => setVals(x => ({ ...x, [v.sleutel]: e.target.value }))}
              onBlur={() => bewaarVeld(v.sleutel)} />
          </label>
        ))}
      </div>

      <hr className="zk-scheiding" />
      <Fotos klusId={klusId} fotos={fotos} />

      <hr className="zk-scheiding" />
      <Aantekeningen klusId={klusId} aantekeningen={aantekeningen} oudeNotities={oudeNotities} />
    </section>
  )
}

function Fotos({ klusId, fotos }: { klusId: number; fotos: Foto[] }) {
  const router = useRouter()
  const invoer = useRef<HTMLInputElement>(null)
  const [titel, setTitel] = useState('')
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState('')
  const [gelukt, setGelukt] = useState('')

  async function upload(bestanden: FileList | null) {
    if (!bestanden?.length) return
    setBezig(true); setFout(''); setGelukt('')
    try {
      for (const f of Array.from(bestanden)) {
        const fd = new FormData()
        fd.append('file', f)
        fd.append('titel', titel || 'Foto')
        const res = await fetch(`/api/klussen/${klusId}/dossier/fotos`, { method: 'POST', body: fd })
        if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error ?? 'Uploaden mislukt') }
      }
      setTitel('')
      setFout('')   // oude foutmelding weg na een geslaagde upload
      setGelukt(bestanden.length === 1 ? 'Foto opgeslagen' : `${bestanden.length} foto's opgeslagen`)
      setTimeout(() => setGelukt(''), 2500)
      router.refresh()
    } catch (e: any) { setFout(e.message) }
    finally { setBezig(false); if (invoer.current) invoer.current.value = '' }
  }

  async function verwijder(f: Foto) {
    if (!confirm(`Foto "${f.titel}" verwijderen?`)) return
    const res = await fetch(`/api/klussen/${klusId}/dossier/fotos?url=${encodeURIComponent(f.url)}`, { method: 'DELETE' })
    if (res.ok) router.refresh(); else alert('Verwijderen mislukt')
  }

  return (
    <div>
      <div className="pd-subkop">
        <span>Foto&apos;s <small>· alleen voor Ozvolt, niet in het klantportaal</small></span>
      </div>
      {fotos.length > 0 && (
        <div className="pd-fotos">
          {fotos.map(f => (
            <figure key={f.url}>
              <a href={f.url} target="_blank" rel="noopener noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={f.url} alt={f.titel} loading="lazy" />
              </a>
              <figcaption>
                <span>{f.titel}</span>
                <button type="button" onClick={() => verwijder(f)} aria-label={`Foto ${f.titel} verwijderen`}><Icon name="x" size={12} /></button>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
      <div className="zk-rij" style={{ marginTop: 8 }}>
        <input className="form-ctrl" placeholder="Wat staat erop? (bv. Meterkast)" value={titel} onChange={e => setTitel(e.target.value)} aria-label="Titel van de foto" />
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => invoer.current?.click()} disabled={bezig} style={{ whiteSpace: 'nowrap' }}>
          <Icon name="upload" size={14} />
          {bezig ? 'Bezig…' : 'Foto'}
        </button>
        <input ref={invoer} type="file" accept="image/*" multiple hidden onChange={e => upload(e.target.files)} />
      </div>
      {fout && <div role="alert" style={{ color: 'var(--red)', fontSize: '.78rem', marginTop: 4 }}>{fout}</div>}
      {gelukt && !fout && <div role="status" style={{ color: 'var(--green)', fontSize: '.78rem', marginTop: 4 }}>✓ {gelukt}</div>}
    </div>
  )
}

function Aantekeningen({ klusId, aantekeningen, oudeNotities }: { klusId: number; aantekeningen: Aantekening[]; oudeNotities: string | null }) {
  const router = useRouter()
  const [tekst, setTekst] = useState('')
  const [bezig, setBezig] = useState(false)
  const [toonAlle, setToonAlle] = useState(false)

  async function voegToe() {
    if (!tekst.trim()) return
    setBezig(true)
    const res = await fetch(`/api/klussen/${klusId}/aantekeningen`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tekst }),
    })
    setBezig(false)
    if (res.ok) { setTekst(''); router.refresh() } else alert('Opslaan mislukt')
  }

  async function verwijder(a: Aantekening) {
    if (!confirm('Aantekening verwijderen?')) return
    const res = await fetch(`/api/klussen/${klusId}/aantekeningen?aantekening=${a.id}`, { method: 'DELETE' })
    if (res.ok) router.refresh()
  }

  const zichtbaar = toonAlle ? aantekeningen : aantekeningen.slice(0, 3)

  return (
    <div>
      <div className="pd-subkop"><span>Aantekeningen <small>· alleen voor jou, nooit voor de klant</small></span></div>
      <div className="zk-rij">
        <textarea className="form-ctrl" rows={1} placeholder="Nieuwe aantekening…" value={tekst} onChange={e => setTekst(e.target.value)}
          aria-label="Nieuwe aantekening" style={{ fontSize: '.84rem', resize: 'vertical', minHeight: 36 }} />
        <button type="button" className="btn btn-primary btn-sm" onClick={voegToe} disabled={bezig || !tekst.trim()}>
          {bezig ? '…' : 'Opslaan'}
        </button>
      </div>
      {zichtbaar.map(a => (
        <div key={a.id} className="pd-notitie">
          <div className="pd-notitie-kop">
            <span>{datumTijd(a.aangemaakt_op)}</span>
            <button type="button" onClick={() => verwijder(a)} aria-label="Aantekening verwijderen"><Icon name="x" size={12} /></button>
          </div>
          <div style={{ whiteSpace: 'pre-wrap' }}>{a.tekst}</div>
        </div>
      ))}
      {aantekeningen.length > 3 && (
        <button type="button" className="vd-meer" style={{ background: 'none', border: 'none', padding: '6px 0 0', cursor: 'pointer', font: 'inherit', fontSize: '.8rem', fontWeight: 600 }}
          onClick={() => setToonAlle(t => !t)}>
          {toonAlle ? 'Minder tonen' : `Alle ${aantekeningen.length} aantekeningen`}
        </button>
      )}
      {oudeNotities && <OudeNotities klusId={klusId} tekst={oudeNotities} />}
    </div>
  )
}

/** De vroegere vrije notities van het project (klussen.notities), nog te lezen en te wijzigen. */
function OudeNotities({ klusId, tekst }: { klusId: number; tekst: string }) {
  const router = useRouter()
  const [waarde, setWaarde] = useState(tekst)
  const [bezig, setBezig] = useState(false)
  async function bewaar() {
    setBezig(true)
    await fetch(`/api/klussen/${klusId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ notities: waarde }) })
    setBezig(false)
    router.refresh()
  }
  return (
    <details className="mini-meer" style={{ marginTop: 8 }}>
      <summary>Eerdere notities</summary>
      <textarea className="form-ctrl" rows={3} value={waarde} onChange={e => setWaarde(e.target.value)} style={{ fontSize: '.84rem' }} />
      {waarde !== tekst && (
        <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 6 }} onClick={bewaar} disabled={bezig}>
          {bezig ? 'Opslaan…' : 'Opslaan'}
        </button>
      )}
    </details>
  )
}

/* ---------- Oplevering ---------- */

type Punt = { sleutel: string; label: string; invoer?: string; gedaan: boolean; automatisch: boolean; waarde: string; op?: string }
type Rapport = { id: number; titel: string; getekend_op: string | null; aangemaakt_op: string }

export function OpleveringKaart({ klusId, punten, rapporten }: { klusId: number; punten: Punt[]; rapporten: Rapport[] }) {
  const router = useRouter()
  const [waarden, setWaarden] = useState<Record<string, string>>(Object.fromEntries(punten.map(p => [p.sleutel, p.waarde])))
  const [bezig, setBezig] = useState<string | null>(null)
  const klaar = punten.filter(p => p.gedaan).length

  async function wissel(p: Punt) {
    if (p.automatisch) return
    const waarde = (waarden[p.sleutel] ?? '').trim()
    // Een punt met invoerveld (serienummers) kan pas af als er minstens één nummer is ingevuld
    if (p.invoer && !p.gedaan && !waarde) return
    setBezig(p.sleutel)
    try {
      // Waarde meesturen: het blur-opslaan van het veld kan nog onderweg zijn
      await patchDossier(klusId, { oplevering: { sleutel: p.sleutel, gedaan: !p.gedaan, ...(p.invoer ? { waarde } : {}) } })
      router.refresh()
    }
    catch (e: any) { alert(e.message) }
    finally { setBezig(null) }
  }

  async function bewaarWaarde(p: Punt) {
    if ((waarden[p.sleutel] ?? '') === p.waarde) return
    try { await patchDossier(klusId, { oplevering: { sleutel: p.sleutel, waarde: waarden[p.sleutel] ?? '' } }); router.refresh() }
    catch (e: any) { alert(e.message) }
  }

  return (
    <section className="zk" aria-label="Oplevering">
      <div className="zk-kop">
        <span>Oplevering</span>
        <small>{klaar}/{punten.length}</small>
      </div>
      <ul className="pd-check">
        {punten.map(p => {
          const mistInvoer = !!p.invoer && !p.gedaan && !(waarden[p.sleutel] ?? '').trim()
          return (
          <li key={p.sleutel}>
            <label style={{ cursor: p.automatisch || mistInvoer ? 'default' : 'pointer' }}
              title={p.automatisch ? 'Volgt vanzelf uit een getekend opleverrapport' : mistInvoer ? `Vul eerst ${p.invoer!.toLowerCase()} in` : undefined}>
              <input type="checkbox" checked={p.gedaan} disabled={p.automatisch || mistInvoer || bezig === p.sleutel} onChange={() => wissel(p)} />
              <span style={{ color: p.gedaan ? 'var(--text)' : 'var(--text-mute)' }}>{p.label}</span>
            </label>
            {p.invoer && (
              <input className="form-ctrl" placeholder={p.invoer} value={waarden[p.sleutel] ?? ''}
                onChange={e => setWaarden(w => ({ ...w, [p.sleutel]: e.target.value }))} onBlur={() => bewaarWaarde(p)}
                aria-label={p.invoer} style={{ fontSize: '.8rem', padding: '5px 8px', marginTop: 4 }} />
            )}
          </li>
          )
        })}
      </ul>
      <hr className="zk-scheiding" />
      {rapporten.map(r => (
        <div key={r.id} className="zk-link">
          <a href={`/klussen/${klusId}/oplevering?rapport=${r.id}`} style={{ color: 'var(--text)', textDecoration: 'none', minWidth: 0 }}>
            <strong style={{ fontSize: '.84rem' }}>{r.titel}</strong>
          </a>
          <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexShrink: 0 }}>
            <span className={`vd-chip ${r.getekend_op ? 'chip-groen' : 'chip-amber'}`}>{r.getekend_op ? 'getekend' : 'niet getekend'}</span>
            <a href={`/rapporten/${r.id}/print`} target="_blank" rel="noopener noreferrer" className="vd-meer" style={{ fontSize: '.78rem' }}>Print</a>
          </span>
        </div>
      ))}
      <div className="zk-knoppen" style={{ marginTop: rapporten.length ? 8 : 0 }}>
        <a href={`/klussen/${klusId}/oplevering`} className="btn btn-ghost btn-sm">
          <Icon name="check-circle" size={15} />
          {rapporten.length ? 'Nieuw opleverrapport' : 'Opleverrapport maken'}
        </a>
      </div>
    </section>
  )
}

/* ---------- Factuur uit offerte ---------- */

export function FactuurUitOfferteKnop({ offerteId, geaccepteerd, label }: { offerteId: number; geaccepteerd: boolean; label: string }) {
  const router = useRouter()
  const [bezig, setBezig] = useState(false)
  async function maak() {
    if (!geaccepteerd && !confirm('Offerte is nog niet geaccepteerd. Toch factureren?')) return
    setBezig(true)
    const res = await fetch(`/api/offertes/${offerteId}/factuur`, { method: 'POST' })
    const data = await res.json().catch(() => ({}))
    if (data.factuurId) { router.push(`/facturen/${data.factuurId}`); return }
    setBezig(false)
    alert(data.error ? `Aanmaken mislukt: ${data.error}` : 'Aanmaken mislukt')
  }
  return (
    <button type="button" className="btn btn-ghost btn-sm" onClick={maak} disabled={bezig} style={{ width: '100%', justifyContent: 'center', borderColor: 'var(--accent)', color: 'var(--accent)' }}>
      <Icon name="receipt" size={15} />
      {bezig ? 'Aanmaken…' : label}
    </button>
  )
}
