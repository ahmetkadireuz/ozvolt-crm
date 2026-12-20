'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

/** Betalingstermijn voor nieuwe facturen (Instellingen → Boekhouding). Bestaande facturen veranderen niet. */
export default function BetaaltermijnBlok({ standaard, eind }: { standaard: number; eind: number | null }) {
  const router = useRouter()
  const [std, setStd] = useState(String(standaard))
  const [afwijkend, setAfwijkend] = useState(eind !== null)
  const [eindW, setEindW] = useState(String(eind ?? standaard))
  const [bezig, setBezig] = useState(false)
  const [melding, setMelding] = useState<string | null>(null)

  async function opslaan(e: React.FormEvent) {
    e.preventDefault()
    setBezig(true); setMelding(null)
    try {
      const res = await fetch('/api/instellingen/betaaltermijn', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ standaard: Number(std), eind: afwijkend ? Number(eindW) : null }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error ?? 'Opslaan mislukt')
      setMelding('Opgeslagen. Geldt voor nieuwe facturen.')
      router.refresh()
    } catch (err: any) {
      setMelding(err.message)
    } finally {
      setBezig(false)
    }
  }

  return (
    <form className="card" style={{ marginBottom: 16 }} onSubmit={opslaan}>
      <div className="section-label">Betalingstermijn</div>
      <p style={{ fontSize: '.84rem', color: 'var(--text-2)', margin: '0 0 12px' }}>
        Voor nieuwe facturen. De algemene voorwaarden noemen 14 dagen. Bestaande facturen houden hun eigen termijn
        (per factuur aan te passen zolang hij niet in Moneybird staat).
      </p>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div>
          <label className="form-label" htmlFor="bt-std">Standaard (dagen)</label>
          <input id="bt-std" className="form-ctrl" type="number" min={1} max={90} value={std} onChange={e => setStd(e.target.value)} style={{ width: 110 }} />
        </div>
        <div>
          <label className="form-label" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" checked={afwijkend} onChange={e => setAfwijkend(e.target.checked)} />
            Eindfactuur bij 50/50 wijkt af
          </label>
          <input className="form-ctrl" type="number" min={1} max={90} value={afwijkend ? eindW : std}
            disabled={!afwijkend} onChange={e => setEindW(e.target.value)} style={{ width: 110 }}
            aria-label="Betalingstermijn eindfactuur (dagen)" />
        </div>
        <button type="submit" className="btn btn-primary btn-sm" disabled={bezig}>{bezig ? 'Bezig…' : 'Opslaan'}</button>
      </div>
      <p style={{ fontSize: '.78rem', color: 'var(--text-mute)', margin: '10px 0 0' }}>
        Nu: nieuwe facturen {standaard} dagen; eindfactuur bij 50/50 {eind === null ? `ook ${standaard} dagen` : `${eind} dagen (bewust afwijkend)`}.
      </p>
      {melding && <p role="status" style={{ fontSize: '.8rem', margin: '8px 0 0' }}>{melding}</p>}
    </form>
  )
}
