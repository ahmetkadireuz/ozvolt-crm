'use client'

import { useRef, useState } from 'react'
import { Invoer, Knop, SegmentKeuze, Veld } from '@/components/ui'
import { leesGetal, vasteVelden, type Getalveld, type Keuzeveld, type Vast } from '@/lib/schouwing-offerte'
import type { ProjectSoort } from '@/lib/project-dossier'
import OfferteUitSchouwing from './OfferteUitSchouwing'
import s from './SchouwingVast.module.css'

/* ============================================================
   Vaste schouwingsvelden (intern): snel in te vullen op de telefoon.
   Keuzes slaan direct op; getallen bij het verlaten van het veld.
   Opgeslagen in project_dossier.schouwing.vast (de vrije tekst blijft apart).
   ============================================================ */

const getalTekst = (v: unknown) => (typeof v === 'number' ? String(v).replace('.', ',') : '')

export default function SchouwingVast({ klusId, soort, begin }: { klusId: number; soort: ProjectSoort; begin: Vast }) {
  const velden = vasteVelden(soort)
  const [waarden, setWaarden] = useState<Vast>(begin)
  const [teksten, setTeksten] = useState<Record<string, string>>(() =>
    Object.fromEntries(velden.filter(v => v.soort === 'getal').map(v => [v.sleutel, getalTekst(begin[v.sleutel])])))
  const [fouten, setFouten] = useState<Record<string, string>>({})
  const [opgeslagen, setOpgeslagen] = useState<string | null>(null)
  const [fout, setFout] = useState('')
  const [open, setOpen] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  async function bewaar(sleutel: string, waarde: string | number | null) {
    setFout('')
    const res = await fetch(`/api/klussen/${klusId}/dossier`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ schouwing_vast: { [sleutel]: waarde } }),
    })
    if (!res.ok) {
      const d = await res.json().catch(() => ({}))
      setFout(d.error ?? 'Opslaan mislukt')
      return false
    }
    setWaarden(w => {
      const n = { ...w }
      if (waarde === null) delete n[sleutel]; else n[sleutel] = waarde
      return n
    })
    setOpgeslagen(sleutel)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setOpgeslagen(o => (o === sleutel ? null : o)), 2500)
    return true
  }

  function kies(v: Keuzeveld, waarde: string) {
    if (waarden[v.sleutel] === waarde) return
    setWaarden(w => ({ ...w, [v.sleutel]: waarde }))
    void bewaar(v.sleutel, waarde)
  }

  function getalKlaar(v: Getalveld) {
    const t = (teksten[v.sleutel] ?? '').trim()
    const oud = waarden[v.sleutel]
    if (t === '') {
      setFouten(f => ({ ...f, [v.sleutel]: '' }))
      if (oud !== undefined) void bewaar(v.sleutel, null)
      return
    }
    const n = leesGetal(t)
    if (n === null || (v.invoer === 'numeric' && !Number.isInteger(n))) {
      setFouten(f => ({ ...f, [v.sleutel]: v.invoer === 'numeric' ? 'Vul een heel getal in' : 'Vul een getal in, bv. 12,5' }))
      return
    }
    setFouten(f => ({ ...f, [v.sleutel]: '' }))
    setTeksten(x => ({ ...x, [v.sleutel]: getalTekst(n) }))
    if (oud !== n) void bewaar(v.sleutel, n)
  }

  const ingevuld = Object.keys(waarden).length > 0
  const label = (tekst: string, sleutel: string) => (
    <>{tekst}{opgeslagen === sleutel && <em role="status" className={s.ok}> ✓ Opgeslagen</em>}</>
  )

  return (
    <div className={s.blok}>
      <div className="pd-subkop">
        <span>Vaste keuzes <small>· voor de offerte, alleen voor Ozvolt</small></span>
      </div>
      {fout && <div role="alert" className={s.fout}>{fout}</div>}
      <div className={s.raster}>
        {velden.map(v => v.soort === 'keuze' ? (
          <SegmentKeuze
            key={v.sleutel}
            hoog
            name={`schouwing-${v.sleutel}`}
            label={label(v.label, v.sleutel)}
            opties={v.opties}
            waarde={typeof waarden[v.sleutel] === 'string' ? (waarden[v.sleutel] as string) : ''}
            onKies={w => kies(v, w)}
          />
        ) : (
          <Veld key={v.sleutel} label={label(v.label, v.sleutel)} hulp={v.hulp} fout={fouten[v.sleutel] || null}>
            <span className={s.getal}>
              <Invoer
                inputMode={v.invoer}
                enterKeyHint="next"
                autoComplete="off"
                value={teksten[v.sleutel] ?? ''}
                onChange={e => setTeksten(x => ({ ...x, [v.sleutel]: e.target.value }))}
                onFocus={e => e.target.select()}
                onBlur={() => getalKlaar(v)}
                onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
              />
              {v.eenheid && <span className={s.eenheid} aria-hidden="true">{v.eenheid}</span>}
            </span>
          </Veld>
        ))}
      </div>
      {ingevuld && (
        <div className={s.knop}>
          <Knop soort="secundair" breed onClick={() => setOpen(true)} aria-haspopup="dialog">Offerte maken uit schouwing</Knop>
        </div>
      )}
      <OfferteUitSchouwing klusId={klusId} open={open} onSluit={() => setOpen(false)} />
    </div>
  )
}
