'use client'

import { useEffect, useState } from 'react'
import { Invoer, Knop, Melding, StatusLabel, Venster } from '@/components/ui'
import { formatEuro } from '@/lib/utils'
import { actuelePrijs, pakketIndicatie, regelProblemen, type Pakket } from '@/lib/pakketten-shared'
import s from './PakketInvoegen.module.css'

const getalTekst = (n: number) => String(n).replace('.', ',')
const leesAantal = (t: string): number | null => {
  const n = Number(t.trim().replace(',', '.'))
  return t.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : null
}

/**
 * Venster "Uit pakket…" (modal op laptop, bottom-sheet op telefoon):
 * 1. pakket kiezen (naam, omschrijving, totaal-indicatie met actuele prijzen),
 * 2. aantallen invullen van regels met "aantal vragen",
 * 3. Invoegen. Het toevoegen zelf doet de ouder (pure functie pakketInvoegen).
 */
export default function PakketInvoegen({ open, onSluit, onInvoegen, toonMarge = false }: {
  open: boolean
  onSluit: () => void
  /** aantallen: per regelindex van het pakket */
  onInvoegen: (pakket: Pakket, aantallen: Record<number, number>) => void
  toonMarge?: boolean
}) {
  const [pakketten, setPakketten] = useState<Pakket[] | null>(null)
  const [fout, setFout] = useState<string | null>(null)
  const [gekozen, setGekozen] = useState<Pakket | null>(null)
  const [aantallen, setAantallen] = useState<Record<number, string>>({})

  // Elke keer opnieuw laden: prijzen in Producten kunnen intussen veranderd zijn
  useEffect(() => {
    if (!open) return
    let weg = false
    setGekozen(null); setAantallen({}); setFout(null); setPakketten(null)
    fetch('/api/pakketten?actief=1', { cache: 'no-store' })
      .then(async res => {
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data?.error ?? 'Pakketten laden mislukt')
        if (!weg) setPakketten(Array.isArray(data.pakketten) ? data.pakketten : [])
      })
      .catch(e => { if (!weg) setFout(e?.message ?? 'Pakketten laden mislukt') })
    return () => { weg = true }
  }, [open])

  function kies(p: Pakket) {
    setGekozen(p)
    const a: Record<number, string> = {}
    p.regels.forEach((r, i) => { if (r.aantal_vragen) a[i] = getalTekst(r.aantal) })
    setAantallen(a)
  }

  const aantalGetallen: Record<number, number> = {}
  let aantalFout: string | null = null
  if (gekozen) {
    for (const [k, t] of Object.entries(aantallen)) {
      const n = leesAantal(t)
      if (n === null) aantalFout ??= `Vul bij "${gekozen.regels[Number(k)]?.omschrijving || gekozen.regels[Number(k)]?.product?.naam}" een geldig aantal in`
      else aantalGetallen[Number(k)] = n
    }
  }
  const indicatie = gekozen ? pakketIndicatie(gekozen.regels, aantalGetallen) : null
  const vragen = gekozen ? gekozen.regels.map((r, i) => ({ r, i })).filter(x => x.r.aantal_vragen) : []

  return (
    <Venster
      open={open}
      onSluit={onSluit}
      titel={gekozen ? `Pakket: ${gekozen.naam}` : 'Uit pakket'}
      beginFocus={gekozen ? undefined : '[data-pakket-keuze]'}
      voet={gekozen ? (
        <>
          <Knop soort="rustig" onClick={() => setGekozen(null)}>Terug</Knop>
          <Knop soort="primair" disabled={!!aantalFout} uitReden={aantalFout} redenAlleenTitel
            onClick={() => onInvoegen(gekozen, aantalGetallen)}>Invoegen</Knop>
        </>
      ) : undefined}
    >
      {!gekozen && (
        <div className={s.lijst} aria-live="polite">
          {fout && <Melding soort="fout">{fout}</Melding>}
          {!fout && pakketten === null && <p className={s.gedempt}>Pakketten laden…</p>}
          {pakketten?.length === 0 && (
            <p className={s.gedempt}>Nog geen actieve pakketten. Maak ze via <a href="/producten/pakketten">Producten &amp; prijzen → Pakketten</a>.</p>
          )}
          {pakketten?.map((p, i) => {
            const ind = pakketIndicatie(p.regels)
            return (
              <button key={p.id} type="button" className={s.keuze} onClick={() => kies(p)} {...(i === 0 ? { 'data-pakket-keuze': '' } : {})}>
                <span className={s.keuzeTekst}>
                  <span className={s.naam}>{p.naam}</span>
                  {p.omschrijving && <span className={s.gedempt}>{p.omschrijving}</span>}
                  <span className={s.labels}>
                    <span className={s.gedempt}>{p.regels.length} regels</span>
                    {ind.zonderPrijs > 0 && <StatusLabel toon="oranje" klein>{ind.zonderPrijs} zonder prijs</StatusLabel>}
                    {ind.inactief > 0 && <StatusLabel toon="oranje" klein>inactief product</StatusLabel>}
                  </span>
                </span>
                <span className={s.prijs}>
                  <span className="bedrag">{formatEuro(ind.verkoop)}</span>
                  <span className={s.gedempt}>ex btw, indicatie</span>
                </span>
              </button>
            )
          })}
        </div>
      )}

      {gekozen && indicatie && (
        <div className={s.stap}>
          {vragen.length > 0 ? (
            <fieldset className={s.aantallen}>
              <legend className={s.legenda}>Aantallen voor deze klus</legend>
              {vragen.map(({ r, i }) => {
                const naam = r.omschrijving || r.product?.naam || `Regel ${i + 1}`
                const prijs = actuelePrijs(r)
                return (
                  <div key={i} className={s.aantalRij}>
                    <label htmlFor={`pakket-aantal-${i}`} className={s.aantalLabel}>
                      {naam}
                      <span className={s.gedempt}>{prijs === null ? 'geen prijs' : `${formatEuro(prijs)} per ${r.eenheid ?? 'st'}`}</span>
                    </label>
                    <span className={s.aantalInvoer}>
                      <Invoer id={`pakket-aantal-${i}`} inputMode="decimal" value={aantallen[i] ?? ''}
                        onChange={e => setAantallen(a => ({ ...a, [i]: e.target.value }))} onFocus={e => e.target.select()}
                        aria-invalid={leesAantal(aantallen[i] ?? '') === null} />
                      <span className={s.eenheid}>{r.eenheid ?? 'st'}</span>
                    </span>
                  </div>
                )
              })}
            </fieldset>
          ) : (
            <p className={s.gedempt}>Dit pakket heeft geen regels waarvan je het aantal per klus invult.</p>
          )}

          <ul className={s.overzicht} aria-label="Wat wordt toegevoegd">
            <li>{gekozen.regels.length} regels, achter de bestaande regels</li>
            {gekozen.uo_items.length > 0 && <li>{gekozen.uo_items.length} uitgangspunten en opties (wat er al staat, wordt overgeslagen)</li>}
            {gekozen.wa_items.length > 0 && <li>{gekozen.wa_items.length} werkafspraken</li>}
            {gekozen.blok === 'thuisbatterij' && <li>Blok Thuisbatterij, als het nog niet is ingevuld</li>}
          </ul>

          <div className={s.totaal}>
            <span>Indicatie ex btw</span>
            <strong className="bedrag">{formatEuro(indicatie.verkoop)}</strong>
          </div>
          {toonMarge && indicatie.marge !== null && (
            <div className={s.totaalKlein}>
              <span>Marge productregels (alleen voor jou)</span>
              <span className="bedrag">{formatEuro(indicatie.marge)}{indicatie.margePct !== null ? ` (${getalTekst(indicatie.margePct)}%)` : ''}</span>
            </div>
          )}
          {gekozen.regels.some(r => regelProblemen(r).length > 0) && (
            <Melding soort="waarschuwing">
              {indicatie.zonderPrijs > 0 && <>{indicatie.zonderPrijs} {indicatie.zonderPrijs === 1 ? 'regel komt' : 'regels komen'} erin zonder prijs: vul ze in de offerte in voor je verstuurt. </>}
              {indicatie.inactief > 0 && <>{indicatie.inactief} {indicatie.inactief === 1 ? 'regel verwijst' : 'regels verwijzen'} naar een inactief product.</>}
            </Melding>
          )}
        </div>
      )}
    </Venster>
  )
}
