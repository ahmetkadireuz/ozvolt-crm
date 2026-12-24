'use client'

import { useState } from 'react'

export default function WachtwoordClient({ verplicht }: { verplicht: boolean }) {
  const [huidig, setHuidig] = useState('')
  const [nieuw, setNieuw] = useState('')
  const [herhaal, setHerhaal] = useState('')
  const [fout, setFout] = useState('')
  const [klaar, setKlaar] = useState(false)
  const [bezig, setBezig] = useState(false)

  async function opslaan(e: React.FormEvent) {
    e.preventDefault()
    setFout('')
    if (nieuw.length < 12) return setFout('Het nieuwe wachtwoord moet minimaal 12 tekens zijn.')
    if (nieuw !== herhaal) return setFout('De twee nieuwe wachtwoorden zijn niet gelijk.')
    setBezig(true)
    try {
      const res = await fetch('/api/auth/wachtwoord', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ huidig, nieuw, herhaal }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error ?? 'Wijzigen mislukt')
      setKlaar(true)
      setHuidig(''); setNieuw(''); setHerhaal('')
      if (verplicht) window.location.href = '/'
    } catch (err: any) {
      setFout(err.message)
    } finally {
      setBezig(false)
    }
  }

  return (
    <form onSubmit={opslaan} className="card" style={{ padding: 20 }}>
      {klaar && <div className="alert alert-ok">Je wachtwoord is gewijzigd. Andere apparaten zijn uitgelogd.</div>}
      {fout && <div className="alert alert-err" role="alert">{fout}</div>}
      <div className="form-group">
        <label className="form-label" htmlFor="ww-huidig">{verplicht ? 'Startwachtwoord' : 'Huidig wachtwoord'}</label>
        <input id="ww-huidig" className="form-ctrl" type="password" autoComplete="current-password" value={huidig} onChange={e => setHuidig(e.target.value)} required maxLength={200} />
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="ww-nieuw">Nieuw wachtwoord (minimaal 12 tekens)</label>
        <input id="ww-nieuw" className="form-ctrl" type="password" autoComplete="new-password" value={nieuw} onChange={e => setNieuw(e.target.value)} required minLength={12} maxLength={200} />
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="ww-herhaal">Nieuw wachtwoord herhalen</label>
        <input id="ww-herhaal" className="form-ctrl" type="password" autoComplete="new-password" value={herhaal} onChange={e => setHerhaal(e.target.value)} required minLength={12} maxLength={200} />
      </div>
      <p className="page-sub" style={{ marginBottom: 16 }}>Tip: een zin van een paar woorden is sterk én goed te onthouden.</p>
      <button type="submit" className="btn btn-primary" disabled={bezig} data-altijd-zichtbaar>
        {bezig ? 'Bezig…' : 'Wachtwoord opslaan'}
      </button>
    </form>
  )
}
