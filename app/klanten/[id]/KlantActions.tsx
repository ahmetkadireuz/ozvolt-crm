'use client'

import { useRouter } from 'next/navigation'
import { useState, useRef } from 'react'
import Icon from '@/components/Icon'
import { btwGeldig, kvkGeldig, normBtw, normKvk, splitsLocatie } from '@/lib/klant-zakelijk'

const tekst = (v: unknown) => String(v ?? '')

// Formulier vullen vanuit de klant. Zijn de losse adresvelden nog leeg, dan de oude
// vrije `locatie` zo goed mogelijk splitsen (wordt pas bij opslaan bewaard).
function beginWaarden(klant: any) {
  const los = klant.adres || klant.postcode || klant.plaats
    ? { adres: tekst(klant.adres), postcode: tekst(klant.postcode), plaats: tekst(klant.plaats) }
    : splitsLocatie(klant.locatie)
  return {
    naam: tekst(klant.naam),
    email: tekst(klant.email),
    telefoon: tekst(klant.telefoon),
    ...los,
    type: klant.type === 'Zakelijk' ? 'Zakelijk' : 'Particulier',
    contactpersoon: tekst(klant.contactpersoon),
    kvk_nummer: tekst(klant.kvk_nummer),
    btw_nummer: tekst(klant.btw_nummer),
    status_notitie: tekst(klant.status_notitie),
  }
}

export default function KlantActions({ klant, klantId }: { klant: any; klantId: number }) {
  const router = useRouter()
  const [form, setForm] = useState(() => beginWaarden(klant))
  const [saving, setSaving] = useState(false)
  const [saveFout, setSaveFout] = useState('')
  const [saveMelding, setSaveMelding] = useState('')
  const zakelijk = form.type === 'Zakelijk'
  const kvkFout = zakelijk && form.kvk_nummer.trim() !== '' && !kvkGeldig(form.kvk_nummer)
  const btwWaarschuwing = zakelijk && form.btw_nummer.trim() !== '' && !btwGeldig(form.btw_nummer)
  const [portaalLink, setPortaalLink] = useState('')
  const [linkBezig, setLinkBezig] = useState(false)

  // Groepenverklaring (opslag heet intern nog groenverklaringen)
  const gvFileRef = useRef<HTMLInputElement>(null)
  const [gvNaam, setGvNaam] = useState('')
  const [gvUploading, setGvUploading] = useState(false)
  const [gvOk, setGvOk] = useState(false)
  const [gvFout, setGvFout] = useState('')

  async function uploadGroenverklaring(file: File) {
    setGvUploading(true)
    setGvFout('')
    const fd = new FormData()
    fd.append('file', file)
    fd.append('klant_id', String(klantId))
    fd.append('naam', gvNaam || file.name)
    const res = await fetch('/api/groenverklaring', { method: 'POST', body: fd })
    if (res.ok) {
      setGvOk(true)
      setGvNaam('')
      setTimeout(() => setGvOk(false), 3000)
      router.refresh()
    } else {
      setGvFout('Upload mislukt')
    }
    setGvUploading(false)
  }

  async function save() {
    setSaveFout('')
    setSaveMelding('')
    if (!form.naam.trim()) { setSaveFout(zakelijk ? 'Vul de bedrijfsnaam in.' : 'Vul de naam in.'); return }
    if (kvkFout) { setSaveFout('KvK-nummer moet uit 8 cijfers bestaan.'); return }
    setSaving(true)
    try {
      const res = await fetch(`/api/klanten/${klantId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          kvk_nummer: normKvk(form.kvk_nummer),
          btw_nummer: normBtw(form.btw_nummer),
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setSaveFout(data?.error || `Opslaan mislukt (fout ${res.status})`)
        return
      }
      setSaveMelding(data?.waarschuwing ? `Opgeslagen. Let op: ${data.waarschuwing}` : 'Opgeslagen ✓')
      router.refresh()
    } catch {
      setSaveFout('Opslaan mislukt: geen verbinding. Probeer het opnieuw.')
    } finally {
      setSaving(false)
    }
  }

  // Aanhef in WhatsApp/mail: bij een bedrijf de contactpersoon, anders de voornaam van de klant
  const aanhefNaam = String((klant.type === 'Zakelijk' && klant.contactpersoon) || klant.naam || '').split(' ')[0]

  async function maakPortaalLink() {
    setLinkBezig(true)
    const res = await fetch('/api/klant/sessie-aanmaken', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ klantId }),
    })
    const data = await res.json()
    setPortaalLink(data.link ?? '')
    setLinkBezig(false)
  }

  async function deleteKlant() {
    if (!confirm(`${klant.naam ?? 'Deze klant'} verwijderen? Alle projecten, offertes en facturen worden ook verwijderd.`)) return
    await fetch(`/api/klanten/${klantId}`, { method: 'DELETE' })
    router.refresh()
    router.push('/klanten')
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card">
        <div className="section-label">Gegevens bewerken</div>
        <div className="form-group">
          <label className="form-label">Type</label>
          <select className="form-ctrl" value={form.type} onChange={e => setForm(prev => ({ ...prev, type: e.target.value }))}>
            <option>Particulier</option>
            <option>Zakelijk</option>
          </select>
        </div>
        <Veld label={zakelijk ? 'Bedrijfsnaam' : 'Naam'} waarde={form.naam} zet={v => setForm(p => ({ ...p, naam: v }))} />
        {zakelijk && (
          <>
            <Veld label="Contactpersoon" waarde={form.contactpersoon} placeholder="bijv. Robert Suge" zet={v => setForm(p => ({ ...p, contactpersoon: v }))} />
            <Veld label="KvK-nummer" waarde={form.kvk_nummer} placeholder="8 cijfers" inputMode="numeric" zet={v => setForm(p => ({ ...p, kvk_nummer: v }))}
              hint={kvkFout ? { fout: true, tekst: 'Een KvK-nummer heeft 8 cijfers.' } : null} />
            <Veld label="Btw-nummer (optioneel)" waarde={form.btw_nummer} placeholder="NL000000000B00" zet={v => setForm(p => ({ ...p, btw_nummer: v }))}
              hint={btwWaarschuwing ? { fout: false, tekst: 'Ongebruikelijk formaat; verwacht NL000000000B00. Wordt wel opgeslagen.' } : null} />
          </>
        )}
        <Veld label="Telefoon" type="tel" waarde={form.telefoon} zet={v => setForm(p => ({ ...p, telefoon: v }))} />
        <Veld label="E-mail" type="email" waarde={form.email} zet={v => setForm(p => ({ ...p, email: v }))} />
        <Veld label="Adres (straat en huisnummer)" waarde={form.adres} placeholder="bijv. Boomkamp 17" zet={v => setForm(p => ({ ...p, adres: v }))} />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 10 }}>
          <Veld label="Postcode" waarde={form.postcode} placeholder="1234 AB" zet={v => setForm(p => ({ ...p, postcode: v }))} />
          <Veld label="Plaats" waarde={form.plaats} zet={v => setForm(p => ({ ...p, plaats: v }))} />
        </div>
        <div className="form-group">
          <label className="form-label">Situatie / notitie</label>
          <textarea
            className="form-ctrl"
            rows={3}
            placeholder="bijv. Wachten op akkoord woningcorporatie..."
            value={form.status_notitie}
            onChange={e => setForm(prev => ({ ...prev, status_notitie: e.target.value }))}
            style={{ resize: 'vertical', fontSize: '.82rem' }}
          />
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={save} disabled={saving} style={{ width: '100%', justifyContent: 'center' }}>
          {saving ? 'Opslaan…' : 'Wijzigingen opslaan'}
        </button>
        {saveFout && <p role="alert" style={{ color: 'var(--tint-red, #dc2626)', fontSize: 12, margin: '8px 0 0' }}>{saveFout}</p>}
        {saveMelding && !saveFout && <p style={{ color: saveMelding.startsWith('Opgeslagen ✓') ? '#16a34a' : 'var(--tint-amber, #b45309)', fontSize: 12, margin: '8px 0 0' }}>{saveMelding}</p>}
      </div>

      {/* Klantportaal link */}
      <div className="card">
        <div className="section-label">Klantportaal</div>
        <p style={{ fontSize: 12, color: 'var(--text-mute)', margin: '0 0 10px' }}>
          Stuur de klant een beveiligde link zodat hij zijn dossier kan bekijken (een jaar geldig, zonder inloggen).
        </p>
        <button type="button" className="btn btn-primary btn-sm" onClick={maakPortaalLink} disabled={linkBezig} style={{ width: '100%', justifyContent: 'center' }}>
          {linkBezig ? 'Aanmaken...' : '🔗 Portaallink aanmaken'}
        </button>
        {portaalLink && (
          <div style={{ marginTop: 10 }}>
            <input
              readOnly
              value={portaalLink}
              onClick={e => (e.target as HTMLInputElement).select()}
              style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--line-strong)', fontSize: 11, fontFamily: 'monospace', boxSizing: 'border-box' }}
            />
            <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
              <button
                type="button"
                onClick={() => { navigator.clipboard.writeText(portaalLink); alert('Link gekopieerd!') }}
                style={{ flex: 1, padding: '7px', borderRadius: 6, background: 'var(--surface-mute)', border: '1px solid var(--line-strong)', fontSize: 12, cursor: 'pointer' }}
              >
                📋 Kopiëren
              </button>
              {klant.telefoon && (() => {
                const tel = (klant.telefoon ?? '').replace(/[^0-9+]/g, '')
                const waNum = tel.startsWith('0') ? '31' + tel.slice(1) : tel.replace(/^\+/, '')
                const waMsg = `Goedendag ${aanhefNaam}, hier is Ozvolt Elektrotechniek. Via deze link kunt u uw dossier bekijken: ${portaalLink}`
                return (
                  <a
                    href={`https://wa.me/${waNum}?text=${encodeURIComponent(waMsg)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ flex: 1, padding: '7px', borderRadius: 6, background: 'var(--tint-green-bg)', border: '1px solid #86efac', fontSize: 12, cursor: 'pointer', textAlign: 'center', textDecoration: 'none', color: 'var(--tint-green)', fontWeight: 600 }}
                  >
                    💬 WhatsApp
                  </a>
                )
              })()}
              {klant.email && (
                <a
                  href={`mailto:${klant.email}?subject=${encodeURIComponent('Uw dossier bij Ozvolt Elektrotechniek')}&body=${encodeURIComponent(`Goedendag ${aanhefNaam},\n\nVia onderstaande link kunt u uw dossier bekijken:\n${portaalLink}\n\nMet vriendelijke groet,\nOzvolt Elektrotechniek`)}`}
                  style={{ flex: 1, padding: '7px', borderRadius: 6, background: 'var(--tint-blue-bg)', border: '1px solid #93c5fd', fontSize: 12, cursor: 'pointer', textAlign: 'center', textDecoration: 'none', color: 'var(--tint-blue)', fontWeight: 600 }}
                >
                  ✉️ E-mail
                </a>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Groepenverklaring / dossier */}
      <div className="card">
        <div className="section-label">Groepenverklaring / dossier</div>
        <p style={{ fontSize: 12, color: 'var(--text-mute)', margin: '0 0 10px' }}>
          Upload een PDF of document dat de klant kan downloaden in zijn portaal.
        </p>
        <div className="form-group">
          <label className="form-label">Documentnaam (optioneel)</label>
          <input
            className="form-ctrl"
            value={gvNaam}
            onChange={e => setGvNaam(e.target.value)}
            placeholder="bijv. Groepenverklaring 2025"
          />
        </div>
        <input
          ref={gvFileRef}
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.webp"
          style={{ display: 'none' }}
          onChange={e => e.target.files?.[0] && uploadGroenverklaring(e.target.files[0])}
        />
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => gvFileRef.current?.click()}
          disabled={gvUploading}
          style={{ width: '100%', justifyContent: 'center' }}
        >
          <Icon name="upload" size={16} />
          {gvUploading ? 'Uploaden…' : 'Document uploaden'}
        </button>
        {gvOk && <p style={{ color: '#16a34a', fontSize: 12, margin: '6px 0 0' }}>✓ Document geüpload</p>}
        {gvFout && <p style={{ color: '#dc2626', fontSize: 12, margin: '6px 0 0' }}>{gvFout}</p>}
      </div>

      <button type="button" className="btn btn-danger-outline btn-sm" onClick={deleteKlant} style={{ width: '100%', justifyContent: 'center' }}>
        <Icon name="trash" size={16} />
        Klant verwijderen
      </button>
    </div>
  )
}

function Veld({ label, waarde, zet, type = 'text', placeholder, inputMode, hint }: {
  label: string
  waarde: string
  zet: (v: string) => void
  type?: string
  placeholder?: string
  inputMode?: 'numeric' | 'text'
  hint?: { fout: boolean; tekst: string } | null
}) {
  return (
    <div className="form-group">
      <label className="form-label">{label}</label>
      <input className="form-ctrl" type={type} value={waarde} placeholder={placeholder} inputMode={inputMode} onChange={e => zet(e.target.value)} />
      {hint && <p style={{ color: hint.fout ? 'var(--tint-red, #dc2626)' : 'var(--tint-amber, #b45309)', fontSize: 11.5, margin: '4px 0 0' }}>{hint.tekst}</p>}
    </div>
  )
}
