'use client'

import { useCallback, useEffect, useState } from 'react'

type Status = {
  verwijzingen: number
  unieke_urls: number
  kolommen: { tabel: string; kolom: string; rijen: number }[]
  geregistreerd: number
  gemigreerd: number
  oud_te_verwijderen: number
  oud_verwijderd: number
  prive_opslag: boolean
}

type Mislukt = { url: string; reden: string }

export default function BestandenClient() {
  const [status, setStatus] = useState<Status | null>(null)
  const [fout, setFout] = useState('')
  const [bezig, setBezig] = useState<'' | 'status' | 'kopieer' | 'verwijder'>('')
  const [log, setLog] = useState<string[]>([])
  const [problemen, setProblemen] = useState<Mislukt[]>([])

  const laad = useCallback(async () => {
    setBezig('status'); setFout('')
    try {
      const res = await fetch('/api/instellingen/bestanden', { cache: 'no-store' })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error ?? 'Status ophalen mislukt')
      setStatus(d)
    } catch (e: any) { setFout(e.message) }
    finally { setBezig('') }
  }, [])

  useEffect(() => { laad() }, [laad])

  async function stap(body: object) {
    const res = await fetch('/api/instellingen/bestanden', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    const d = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(d.error ?? 'Stap mislukt')
    return d
  }

  async function kopieer() {
    setBezig('kopieer'); setFout(''); setLog([]); setProblemen([])
    const overslaan: string[] = []
    let totaal = { gekopieerd: 0, hergebruikt: 0, verwijzingen: 0 }
    try {
      for (let i = 0; i < 200; i++) {
        const r = await stap({ actie: 'kopieer', overslaan })
        totaal = { gekopieerd: totaal.gekopieerd + r.gekopieerd, hergebruikt: totaal.hergebruikt + r.hergebruikt, verwijzingen: totaal.verwijzingen + r.verwijzingen_bijgewerkt }
        for (const m of r.mislukt as Mislukt[]) overslaan.push(m.url)
        if (r.mislukt.length) setProblemen(p => [...p, ...r.mislukt])
        setLog(l => [...l, `Stap ${i + 1}: ${r.verwerkt} verwerkt, ${r.gekopieerd} gekopieerd, ${r.verwijzingen_bijgewerkt} verwijzingen bijgewerkt${r.mislukt.length ? `, ${r.mislukt.length} mislukt` : ''}`])
        if (r.verwerkt === 0) break
      }
      setLog(l => [...l, `Klaar: ${totaal.gekopieerd} bestanden gekopieerd, ${totaal.hergebruikt} al eerder gekopieerd, ${totaal.verwijzingen} verwijzingen bijgewerkt.`])
    } catch (e: any) { setFout(e.message) }
    finally { setBezig(''); laad() }
  }

  async function verwijderOud() {
    const n = status?.oud_te_verwijderen ?? 0
    if (!confirm(`${n} oude openbare bestanden definitief verwijderen?\n\nAlleen bestanden waarvan de privé-kopie gecontroleerd is en die nergens meer in het CRM gebruikt worden. Oude links in eerder verstuurde mails werken daarna niet meer. Dit kan niet ongedaan worden gemaakt.`)) return
    setBezig('verwijder'); setFout(''); setLog([]); setProblemen([])
    let totaal = 0
    try {
      for (let i = 0; i < 200; i++) {
        const r = await stap({ actie: 'verwijder-oud', bevestiging: 'VERWIJDEREN' })
        totaal += r.verwijderd
        if (r.overgeslagen.length) setProblemen(p => [...p, ...r.overgeslagen])
        setLog(l => [...l, `Stap ${i + 1}: ${r.verwijderd} verwijderd${r.overgeslagen.length ? `, ${r.overgeslagen.length} overgeslagen` : ''}`])
        if (r.klaar || r.verwijderd === 0) break
      }
      setLog(l => [...l, `Klaar: ${totaal} oude openbare bestanden verwijderd.`])
    } catch (e: any) { setFout(e.message) }
    finally { setBezig(''); laad() }
  }

  const kaart: React.CSSProperties = { maxWidth: 720, marginBottom: 16 }
  const getal: React.CSSProperties = { fontWeight: 700, fontVariantNumeric: 'tabular-nums' }

  return (
    <div>
      {fout && <div className="alert alert-err" style={{ maxWidth: 720 }}>{fout}</div>}

      <div className="zk" style={kaart}>
        <h2 className="zk-kop">Hoe het nu werkt</h2>
        <div className="zk-uitleg" style={{ marginTop: 0 }}>
          Nieuwe uploads (projectfoto&apos;s, opleverrapporten, groepenverklaringen, offertebijlagen en -foto&apos;s,
          productfoto&apos;s) staan niet meer op een openbare link. Ze zijn alleen te openen via het CRM:
          jij ziet alles; een klant ziet in zijn portaal alleen zijn eigen rapporten, groepenverklaringen en offertes
          — nooit dossierfoto&apos;s; de offertepagina geeft alleen tijdelijke links naar de bijlagen van die offerte.
          <br /><br />
          Opslag:{' '}
          {status == null ? '…' : status.prive_opslag
            ? <strong>privé Blob-store (afgeschermd door Vercel)</strong>
            : <strong>bestaande Blob-store met een onraadbaar pad; de echte link verlaat de server nooit. Voor
              volledig privé-opslag: maak in Vercel een privé Blob-store aan en zet BLOB_PRIVE_STORE_ID.</strong>}
        </div>
      </div>

      <div className="zk" style={kaart}>
        <h2 className="zk-kop">Bestaande bestanden overzetten</h2>
        <div className="zk-uitleg" style={{ marginTop: 0, marginBottom: 12 }}>
          Oudere bestanden staan nog op een openbare link (iedereen met de link kan ze openen).
          <strong> Stap 1</strong> kopieert ze naar de nieuwe opslag en past alle verwijzingen in het CRM aan.
          Er gaat niets verloren: het origineel blijft staan. Je kunt dit veilig vaker doen.
          <strong> Stap 2</strong> verwijdert daarna de oude openbare bestanden — alleen als de kopie gecontroleerd is
          en de oude link nergens meer in het CRM staat.
        </div>

        {status && (
          <table style={{ fontSize: '.86rem', marginBottom: 14, borderCollapse: 'collapse' }}>
            <tbody>
              <tr><td style={{ paddingRight: 16 }}>Openbare links nog in de database</td><td style={getal}>{status.unieke_urls} <span style={{ fontWeight: 400, color: 'var(--text-soft)' }}>({status.verwijzingen} plekken)</span></td></tr>
              <tr><td style={{ paddingRight: 16 }}>Bestanden in de nieuwe opslag</td><td style={getal}>{status.geregistreerd}</td></tr>
              <tr><td style={{ paddingRight: 16 }}>Waarvan overgezet</td><td style={getal}>{status.gemigreerd}</td></tr>
              <tr><td style={{ paddingRight: 16 }}>Oude openbare bestanden nog aanwezig</td><td style={getal}>{status.oud_te_verwijderen}</td></tr>
              <tr><td style={{ paddingRight: 16 }}>Oude openbare bestanden verwijderd</td><td style={getal}>{status.oud_verwijderd}</td></tr>
            </tbody>
          </table>
        )}
        {status && status.kolommen.length > 0 && (
          <div className="zk-uitleg" style={{ marginTop: 0, marginBottom: 12 }}>
            Gevonden in: {status.kolommen.map(k => `${k.tabel}.${k.kolom} (${k.rijen})`).join(', ')}
          </div>
        )}

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-primary" disabled={!!bezig || !status || status.unieke_urls === 0} onClick={kopieer}>
            {bezig === 'kopieer' ? 'Bezig met kopiëren…' : 'Stap 1: kopiëren naar privé-opslag'}
          </button>
          <button type="button" className="btn btn-danger-outline" disabled={!!bezig || !status || status.oud_te_verwijderen === 0} onClick={verwijderOud}>
            {bezig === 'verwijder' ? 'Bezig met verwijderen…' : 'Stap 2: oude openbare bestanden verwijderen'}
          </button>
          <button type="button" className="btn btn-ghost" disabled={!!bezig} onClick={laad}>
            {bezig === 'status' ? 'Controleren…' : 'Opnieuw controleren'}
          </button>
        </div>

        {log.length > 0 && (
          <ul style={{ fontSize: '.82rem', marginTop: 14, paddingLeft: 18, color: 'var(--text-soft)' }}>
            {log.map((r, i) => <li key={i}>{r}</li>)}
          </ul>
        )}
        {problemen.length > 0 && (
          <div className="alert alert-err" style={{ marginTop: 12 }}>
            <strong>Niet gelukt ({problemen.length}):</strong>
            <ul style={{ margin: '6px 0 0', paddingLeft: 18, wordBreak: 'break-all' }}>
              {problemen.slice(0, 30).map((p, i) => <li key={i}>{p.reden} — {p.url.split('/').pop()}</li>)}
            </ul>
          </div>
        )}
      </div>
    </div>
  )
}
