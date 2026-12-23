'use client'

import { useState } from 'react'
import type { Gebruiker } from '@/lib/gebruikers'
import { ROL_NAMEN } from '@/lib/rollen'

const datumTijd = (s: string | null) =>
  s ? new Date(s).toLocaleString('nl-NL', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Amsterdam' }) : '—'

export default function GebruikersClient({ begin, mijnId }: { begin: Gebruiker[]; mijnId: number | null }) {
  const [gebruikers, setGebruikers] = useState(begin)
  const [gebruikersnaam, setGebruikersnaam] = useState('')
  const [naam, setNaam] = useState('')
  const [rol, setRol] = useState<'meekijk' | 'eigenaar'>('meekijk')
  const [fout, setFout] = useState('')
  const [bezig, setBezig] = useState(false)
  // Eenmalig zichtbaar startwachtwoord
  const [start, setStart] = useState<{ wie: string; wachtwoord: string } | null>(null)

  async function herlaad() {
    const res = await fetch('/api/gebruikers', { cache: 'no-store' })
    const d = await res.json().catch(() => ({}))
    if (res.ok) setGebruikers(d.gebruikers)
  }

  async function toevoegen(e: React.FormEvent) {
    e.preventDefault()
    setFout(''); setStart(null); setBezig(true)
    try {
      const res = await fetch('/api/gebruikers', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gebruikersnaam, naam, rol }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error ?? 'Toevoegen mislukt')
      setStart({ wie: d.gebruiker.gebruikersnaam, wachtwoord: d.startwachtwoord })
      setGebruikersnaam(''); setNaam(''); setRol('meekijk')
      await herlaad()
    } catch (err: any) { setFout(err.message) } finally { setBezig(false) }
  }

  async function actie(g: Gebruiker, soort: 'deactiveren' | 'activeren' | 'nieuw-wachtwoord') {
    const vraag = soort === 'deactiveren'
      ? `${g.gebruikersnaam} deactiveren? Deze gebruiker wordt direct overal uitgelogd.`
      : soort === 'nieuw-wachtwoord'
        ? `Nieuw startwachtwoord voor ${g.gebruikersnaam}? Het oude wachtwoord werkt dan niet meer en de gebruiker wordt overal uitgelogd.`
        : `${g.gebruikersnaam} weer activeren?`
    if (!confirm(vraag)) return
    setFout(''); setStart(null); setBezig(true)
    try {
      const res = await fetch(`/api/gebruikers/${g.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actie: soort }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error ?? 'Mislukt')
      if (d.startwachtwoord) setStart({ wie: g.gebruikersnaam, wachtwoord: d.startwachtwoord })
      await herlaad()
    } catch (err: any) { setFout(err.message) } finally { setBezig(false) }
  }

  return (
    <div style={{ display: 'grid', gap: 16, maxWidth: 900 }}>
      {fout && <div className="alert alert-err" role="alert">{fout}</div>}
      {start && (
        <div className="alert alert-warn">
          <strong>Startwachtwoord voor {start.wie}:</strong>{' '}
          <code style={{ fontSize: '1rem', userSelect: 'all' }}>{start.wachtwoord}</code>
          <div style={{ marginTop: 6 }}>
            Dit wachtwoord is maar één keer zichtbaar. Geef het veilig door (niet in dezelfde mail als de gebruikersnaam).
            Bij de eerste login moet de gebruiker een eigen wachtwoord kiezen.
          </div>
        </div>
      )}

      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr><th>Gebruiker</th><th>Rol</th><th>Status</th><th>Laatst ingelogd</th><th></th></tr>
            </thead>
            <tbody>
              {gebruikers.length === 0 && (
                <tr><td colSpan={5}>Nog geen gebruikers. De eigenaar wordt aangemaakt bij de eerste login.</td></tr>
              )}
              {gebruikers.map(g => (
                <tr key={g.id} style={{ cursor: 'default', opacity: g.actief ? 1 : 0.6 }}>
                  <td>
                    <strong>{g.naam || g.gebruikersnaam}</strong>
                    <div style={{ fontSize: '.76rem', color: 'var(--text-mute)' }}>{g.gebruikersnaam}{g.id === mijnId ? ' (jij)' : ''}</div>
                  </td>
                  <td>{ROL_NAMEN[g.rol]}</td>
                  <td>
                    {g.actief ? <span className="badge badge-geaccepteerd">Actief</span> : <span className="badge badge-afgerond">Gedeactiveerd</span>}
                    {g.actief && g.moet_wachtwoord_wijzigen && <div style={{ fontSize: '.72rem', color: 'var(--text-mute)', marginTop: 4 }}>Moet nog een eigen wachtwoord kiezen</div>}
                  </td>
                  <td>{datumTijd(g.laatst_ingelogd_op)}</td>
                  <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                    {g.id !== mijnId && (
                      <>
                        <button className="btn btn-ghost btn-sm" disabled={bezig} onClick={() => actie(g, 'nieuw-wachtwoord')}>Nieuw startwachtwoord</button>{' '}
                        {g.actief
                          ? <button className="btn btn-danger btn-sm" disabled={bezig} onClick={() => actie(g, 'deactiveren')}>Deactiveren</button>
                          : <button className="btn btn-ghost btn-sm" disabled={bezig} onClick={() => actie(g, 'activeren')}>Activeren</button>}
                      </>
                    )}
                    {g.id === mijnId && <a href="/wachtwoord" className="btn btn-ghost btn-sm">Wachtwoord wijzigen</a>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <form onSubmit={toevoegen} className="card" style={{ padding: 20 }}>
        <h2 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: 12 }}>Gebruiker toevoegen</h2>
        <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
          <div className="form-group">
            <label className="form-label" htmlFor="g-naam">Naam</label>
            <input id="g-naam" className="form-ctrl" value={naam} onChange={e => setNaam(e.target.value)} required maxLength={200} placeholder="Bijv. Boekhouder De Vries" />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="g-gebruikersnaam">Gebruikersnaam</label>
            <input id="g-gebruikersnaam" className="form-ctrl" value={gebruikersnaam} onChange={e => setGebruikersnaam(e.target.value.toLowerCase())} required minLength={3} maxLength={50} pattern="[a-z0-9._@\-]+" placeholder="bijv. boekhouder" autoComplete="off" />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="g-rol">Rol</label>
            <select id="g-rol" className="form-ctrl" value={rol} onChange={e => setRol(e.target.value as 'meekijk' | 'eigenaar')}>
              <option value="meekijk">{ROL_NAMEN.meekijk}</option>
              <option value="eigenaar">{ROL_NAMEN.eigenaar}</option>
            </select>
          </div>
        </div>
        <button type="submit" className="btn btn-primary" disabled={bezig}>{bezig ? 'Bezig…' : 'Toevoegen'}</button>
      </form>
    </div>
  )
}
