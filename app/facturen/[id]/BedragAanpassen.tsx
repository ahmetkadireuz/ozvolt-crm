'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { formatEuro, isCorrectieRegel, termijnCorrectie, type RegelItem } from '@/lib/utils'
import BedragInput from '@/components/BedragInput'
import { bedragInvoerTekst, parseBedrag } from '@/lib/bedrag'

type Props = {
  factuurId: number
  factuur: { factuurnummer: string | null; soort: string; regels?: RegelItem[] | null; btw_pct: number | string }
  /** Waarom aanpassen niet (meer) kan, bv. betaald of in Moneybird; null = het kan */
  blokkade: string | null
  /** Definitieve termijn: aanpassen = crediteren + nieuwe factuur met het nieuwe bedrag */
  viaCreditnota?: boolean
  /** De andere helft van de splitsing; `open` = die is ook nog niet betaald en niet in Moneybird */
  andere: { factuurnummer: string; open: boolean } | null
}

/**
 * Meer-/minderwerk op een nog open voorschot- of eindfactuur: nieuw bedrag via één correctieregel.
 * Toont ook de rustige melding als het bedrag al is aangepast.
 */
export default function BedragAanpassen({ factuurId, factuur: f, blokkade, andere, viaCreditnota = false }: Props) {
  const router = useRouter()
  const factuur = { ...f, factuurnummer: f.factuurnummer ?? 'Concept' }
  const btw = Number(factuur.btw_pct ?? 21)
  const regels: RegelItem[] = Array.isArray(factuur.regels) ? factuur.regels : []
  const som = (rs: RegelItem[]) => rs.reduce((s, r) => s + Number(r.aantal) * Number(r.prijs), 0)
  const incl = (ex: number) => Math.round(ex * (1 + btw / 100) * 100) / 100
  const correctie = regels.find(isCorrectieRegel) ?? null
  const basisEx = som(regels.filter(r => !isCorrectieRegel(r)))
  const huidigEx = som(regels)

  const [open, setOpen] = useState(false)
  const [inclBtw, setInclBtw] = useState(true)
  const [bedrag, setBedrag] = useState('')
  const [omschrijving, setOmschrijving] = useState(correctie?.omschrijving ?? '')
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState<string | null>(null)

  // Nederlandse notatie (1.234,56) via de gedeelde parser; ongeldig = null
  const getal = parseBedrag(bedrag) ?? NaN
  const geldig = Number.isFinite(getal) && getal > 0
  const nieuw = geldig ? termijnCorrectie(basisEx, btw, getal, inclBtw) : null
  const teken = (n: number) => `${n < 0 ? '−' : '+'} ${formatEuro(Math.abs(n))}`

  async function stuur(method: 'POST' | 'DELETE', body?: unknown) {
    setBezig(true)
    setFout(null)
    const res = await fetch(`/api/facturen/${factuurId}/bedrag-aanpassen`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
    const data = await res.json().catch(() => ({}))
    setBezig(false)
    if (!res.ok) { setFout(data?.error ?? 'Bedrag aanpassen mislukt'); return }
    setOpen(false)
    setBedrag('')
    // Via creditnota: door naar de nieuwe factuur
    if (data?.naar) router.push(`/facturen/${data.naar}`)
    else router.refresh()
  }

  function opslaan(e: React.FormEvent) {
    e.preventDefault()
    if (!nieuw) { setFout('Vul het nieuwe bedrag in'); return }
    if (nieuw.ex <= 0) { setFout('Het nieuwe bedrag moet hoger zijn dan € 0'); return }
    if (!omschrijving.trim()) { setFout('Vul een korte omschrijving voor de klant in'); return }
    if (!confirm(
      `Bedrag van factuur ${factuur.factuurnummer} aanpassen?\n\n` +
      `${formatEuro(incl(huidigEx))} → ${formatEuro(nieuw.incl)} incl. btw (${formatEuro(nieuw.ex)} ex.)\n` +
      `Correctieregel: "${omschrijving.trim()}" ${teken(nieuw.correctie)} ex. btw\n\n` +
      (andere ? `Factuur ${andere.factuurnummer} verandert niet. ` : '') +
      (viaCreditnota
        ? `Factuur ${factuur.factuurnummer} is al verstuurd en wordt niet overschreven: hij wordt gecrediteerd (creditnota) en er komt een nieuwe factuur met het nieuwe bedrag, die ook naar Moneybird gaat.`
        : 'Een eerder aangemaakte Tikkie voor het oude bedrag wordt niet meer getoond (er komt geen nieuwe Tikkie). De betaallink rekent met het nieuwe bedrag.')
    )) return
    stuur('POST', { bedrag: getal, inclBtw, omschrijving: omschrijving.trim() })
  }

  function verwijder() {
    if (!confirm(viaCreditnota
      ? `Correctie verwijderen? Factuur ${factuur.factuurnummer} wordt gecrediteerd en er komt een nieuwe factuur van ${formatEuro(incl(basisEx))} incl. btw.`
      : `Correctie verwijderen? Factuur ${factuur.factuurnummer} wordt weer ${formatEuro(incl(basisEx))} incl. btw. Een Tikkie voor het huidige bedrag wordt niet meer getoond.`)) return
    stuur('DELETE')
  }

  // Betaald of in Moneybird zonder correctie: niets te melden en niets te doen
  if (blokkade && !correctie) return null

  return (
    <div className="card" style={{ marginBottom: 16, background: correctie ? 'var(--soft-blue)' : undefined }}>
      {correctie ? (
        <div style={{ fontSize: '.84rem', color: 'var(--text)' }}>
          <strong>Bedrag aangepast: {formatEuro(incl(huidigEx))} incl. btw</strong>{' '}
          (correctie {teken(incl(Number(correctie.aantal) * Number(correctie.prijs)))} incl. btw, was {formatEuro(incl(basisEx))})
          <div style={{ fontSize: '.78rem', color: 'var(--text-mute)', marginTop: 2 }}>
            Regel op de factuur: “{correctie.omschrijving}”. Dit is een bewuste aanpassing; de splitsing hoeft niet hersteld te worden.
          </div>
        </div>
      ) : (
        <div style={{ fontSize: '.84rem', color: 'var(--text)' }}>
          <strong>Prijs gewijzigd na de splitsing?</strong>{' '}
          <span style={{ color: 'var(--text-mute)' }}>
            Pas het bedrag van deze {factuur.soort === 'voorschot' ? 'voorschotfactuur' : 'eindfactuur'} aan; de klant ziet het verschil als aparte regel.
          </span>
        </div>
      )}

      {!blokkade && !open && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setOpen(true); setFout(null) }} disabled={bezig}>
            {correctie ? 'Bedrag opnieuw aanpassen' : 'Bedrag aanpassen (meer-/minderwerk)'}
          </button>
          {correctie && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={verwijder} disabled={bezig}>
              {bezig ? 'Bezig…' : 'Correctie verwijderen'}
            </button>
          )}
        </div>
      )}

      {!blokkade && open && (
        <form onSubmit={opslaan} style={{ marginTop: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 12 }}>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Nieuw bedrag van deze factuur (€)</label>
              <BedragInput value={bedrag} onChange={t => setBedrag(t)} naam="Bedrag" min={0.01}
                placeholder={bedragInvoerTekst(incl(huidigEx))} autoFocus />
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Bedrag is</label>
              <select className="form-ctrl" value={inclBtw ? 'incl' : 'ex'} onChange={e => setInclBtw(e.target.value === 'incl')}>
                <option value="incl">incl. btw ({btw}%)</option>
                <option value="ex">ex. btw</option>
              </select>
            </div>
          </div>
          <div className="form-group" style={{ marginTop: 12, marginBottom: 0 }}>
            <label className="form-label">Omschrijving voor de klant (komt als regel op de factuur)</label>
            <input className="form-ctrl" value={omschrijving} onChange={e => setOmschrijving(e.target.value)} maxLength={200}
              placeholder="Bv. Minderwerk: extra werkzaamheden vervallen" />
          </div>
          {nieuw && (
            <div style={{ fontSize: '.8rem', color: 'var(--text-mute)', marginTop: 10 }}>
              {nieuw.ex <= 0 ? 'Het nieuwe bedrag moet hoger zijn dan € 0.' : (
                <>
                  Wordt <strong>{formatEuro(nieuw.incl)} incl. btw</strong> ({formatEuro(nieuw.ex)} ex.), nu {formatEuro(incl(huidigEx))}.
                  {' '}Correctieregel: {teken(nieuw.correctie)} ex. btw.
                  {inclBtw && Math.abs(nieuw.incl - getal) >= 0.005 && <> Let op: {formatEuro(getal)} incl. is niet precies te maken met hele centen ex. btw.</>}
                  {Math.abs(nieuw.correctie) < 0.005 && <> Dat is het bedrag van de splitsing: er komt geen correctieregel{correctie ? ' meer' : ''}.</>}
                </>
              )}
            </div>
          )}
          <div style={{ fontSize: '.76rem', color: 'var(--text-soft)', marginTop: 8, lineHeight: 1.5 }}>
            {viaCreditnota
              ? <>Factuur {factuur.factuurnummer} is al verstuurd: die wordt gecrediteerd en er komt een nieuwe factuur met het nieuwe bedrag{andere ? `; factuur ${andere.factuurnummer} blijft zoals hij is` : ''}.</>
              : <>Alleen factuur {factuur.factuurnummer} verandert{andere ? `; factuur ${andere.factuurnummer} blijft zoals hij is` : ''}.</>}
            {andere?.open && <> Wil je het nieuwe totaal opnieuw 50/50 verdelen? Gebruik dan “Splitsing terugdraaien”, pas de regels aan en splits opnieuw.</>}
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button type="submit" className="btn btn-primary btn-sm" disabled={bezig}>{bezig ? 'Opslaan…' : 'Bedrag aanpassen'}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)} disabled={bezig}>Annuleren</button>
          </div>
        </form>
      )}
      {fout && <div style={{ marginTop: 8, fontSize: 12, color: '#dc2626' }}>{fout}</div>}
    </div>
  )
}
