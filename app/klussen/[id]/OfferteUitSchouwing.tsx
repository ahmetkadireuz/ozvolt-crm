'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Knop, Melding, Venster } from '@/components/ui'
import { formatEuro } from '@/lib/utils'
import { voorstelTotaal, type Voorstel, type VoorstelRegel, type VoorstelTekst, type VoorstelWa } from '@/lib/schouwing-offerte'
import type { OfferteStand } from '@/lib/schouwing-offerte-server'
import s from './OfferteUitSchouwing.module.css'

type Antwoord = { voorstel: Voorstel; stand: OfferteStand }
type Modus = 'toevoegen' | 'nieuw'

const getal = (n: number) => n.toLocaleString('nl-NL', { maximumFractionDigits: 2 })

/**
 * Voorbeeldvenster "Offerte maken uit schouwing" (modal op laptop, bottom-sheet op telefoon).
 * Toont het voorstel met actuele prijzen; Ahmet vinkt uit wat niet hoeft en maakt dan de offerte.
 * De server rekent het voorstel bij "Offerte maken" opnieuw uit (geen prijzen uit de browser).
 */
export default function OfferteUitSchouwing({ klusId, open, onSluit }: { klusId: number; open: boolean; onSluit: () => void }) {
  const router = useRouter()
  const [data, setData] = useState<Antwoord | null>(null)
  const [laadFout, setLaadFout] = useState<string | null>(null)
  const [uit, setUit] = useState<Set<string>>(new Set())
  const [modus, setModus] = useState<Modus>('nieuw')
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let weg = false
    setData(null); setLaadFout(null); setFout(null); setUit(new Set())
    fetch(`/api/klussen/${klusId}/schouwing-offerte`, { cache: 'no-store' })
      .then(async res => {
        const d = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(d?.error ?? 'Voorstel laden mislukt')
        if (weg) return
        setData(d)
        setUit(new Set(Array.isArray(d.voorstel?.standaardUit) ? d.voorstel.standaardUit : []))
        setModus(d.stand?.concept ? 'toevoegen' : 'nieuw')
      })
      .catch(e => { if (!weg) setLaadFout(e?.message ?? 'Voorstel laden mislukt') })
    return () => { weg = true }
  }, [open, klusId])

  function wissel(sleutel: string) {
    setUit(u => {
      const n = new Set(u)
      if (n.has(sleutel)) n.delete(sleutel); else n.add(sleutel)
      return n
    })
  }

  async function maak() {
    if (!data) return
    setBezig(true); setFout(null)
    const { stand } = data
    const lopend = stand.concept ?? stand.verstuurd
    try {
      const res = await fetch(`/api/klussen/${klusId}/schouwing-offerte`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          modus, uit: Array.from(uit),
          offerteId: modus === 'toevoegen' ? stand.concept?.id : null,
          vervang: modus === 'nieuw' ? lopend?.id ?? null : null,
          tochApart: modus === 'nieuw' && !lopend && !!stand.getekend,
        }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok || !d.offerteId) throw new Error(d?.error ?? 'Offerte maken mislukt')
      router.push(`/offertes/${d.offerteId}?msg=${encodeURIComponent(d.samenvatting ?? 'Offerte gemaakt uit de schouwing.')}`)
    } catch (e: any) {
      setFout(e?.message ?? 'Offerte maken mislukt')
      setBezig(false)
    }
  }

  const v = data?.voorstel
  const totaal = v ? voorstelTotaal(v, uit) : null
  const niets = v ? (v.pakketRegels.length + v.extraRegels.length + v.opties.length + v.uitgangspunten.length + v.werkafspraken.length) === 0 : false
  const allesUit = v ? [...v.pakketRegels, ...v.extraRegels, ...v.opties, ...v.uitgangspunten, ...v.werkafspraken].every(x => uit.has(x.sleutel)) : true
  const stand = data?.stand

  const regelRij = (r: VoorstelRegel) => {
    const aan = !uit.has(r.sleutel)
    const zonderPrijs = !(Number(r.prijs) > 0)
    return (
      <li key={r.sleutel}>
        <label className={s.rij} data-uit={!aan || undefined}>
          <input type="checkbox" checked={aan} onChange={() => wissel(r.sleutel)} />
          <span className={s.rijTekst}>
            <span className={s.naam}>{r.omschrijving || 'Regel zonder omschrijving'}</span>
            <span className={s.sub}>
              {getal(r.aantal)} {r.eenheid} × {zonderPrijs ? <span className={s.ontbreekt}>prijs invullen</span> : formatEuro(Number(r.prijs))}
              {r.reden && <> · {r.reden}</>}
            </span>
          </span>
          <span className={`${s.bedrag} bedrag`}>{zonderPrijs ? '—' : formatEuro(r.aantal * Number(r.prijs))}</span>
        </label>
      </li>
    )
  }
  const tekstRij = (t: VoorstelTekst | VoorstelWa) => {
    const aan = !uit.has(t.sleutel)
    const titel = 'titel' in t ? t.titel : t.omschrijving
    const tekst = 'tekst' in t ? t.tekst : t.toelichting
    return (
      <li key={t.sleutel}>
        <label className={s.rij} data-uit={!aan || undefined}>
          <input type="checkbox" checked={aan} onChange={() => wissel(t.sleutel)} />
          <span className={s.rijTekst}>
            <span className={s.naam}>{titel}</span>
            {tekst && <span className={s.sub}>{tekst}</span>}
            {'reden' in t && t.reden && <span className={s.reden}>Waarom: {t.reden}</span>}
          </span>
          {'meerprijs' in t && t.meerprijs != null && <span className={`${s.bedrag} bedrag`}>+ {formatEuro(t.meerprijs)}</span>}
        </label>
      </li>
    )
  }

  return (
    <Venster
      open={open}
      onSluit={onSluit}
      titel="Offerte maken uit schouwing"
      beginFocus="[data-venster-start]"
      voet={data ? (
        <>
          <Knop soort="rustig" onClick={onSluit}>Annuleren</Knop>
          <Knop soort="primair" onClick={maak} bezig={bezig} bezigTekst="Bezig…" disabled={allesUit}
            uitReden={allesUit ? 'Alles is uitgevinkt' : null} redenAlleenTitel>
            {modus === 'toevoegen' ? 'Toevoegen' : 'Offerte maken'}
          </Knop>
        </>
      ) : undefined}
    >
      <div className={s.inhoud} aria-live="polite">
        {laadFout && <Melding soort="fout">{laadFout}</Melding>}
        {!laadFout && !data && <p className={s.gedempt}>Voorstel maken…</p>}

        {v && stand && (
          <>
            <span data-venster-start tabIndex={-1} />
            {v.waarschuwingen.length > 0 && (
              <Melding soort="waarschuwing" titel="Let op:">
                <ul className={s.meldLijst}>{v.waarschuwingen.map(w => <li key={w}>{w}</li>)}</ul>
              </Melding>
            )}
            {niets && <Melding soort="info">Uit deze schouwing volgt nog niets voor de offerte. Vul meer vaste keuzes in.</Melding>}

            {v.pakketRegels.length > 0 && (
              <section>
                <h3 className={s.kop}>Pakket: {v.pakket?.naam}</h3>
                <ul className={s.lijst}>{v.pakketRegels.map(regelRij)}</ul>
              </section>
            )}
            {v.extraRegels.length > 0 && (
              <section>
                <h3 className={s.kop}>Extra regels uit de schouwing</h3>
                <ul className={s.lijst}>{v.extraRegels.map(regelRij)}</ul>
              </section>
            )}
            {v.opties.length > 0 && (
              <section>
                <h3 className={s.kop}>Opties voor de klant <small>tellen niet mee in het totaal</small></h3>
                <ul className={s.lijst}>{v.opties.map(tekstRij)}</ul>
              </section>
            )}
            {v.uitgangspunten.length > 0 && (
              <section>
                <h3 className={s.kop}>Uitgangspunten</h3>
                <ul className={s.lijst}>{v.uitgangspunten.map(tekstRij)}</ul>
              </section>
            )}
            {v.werkafspraken.length > 0 && (
              <section>
                <h3 className={s.kop}>Werkafspraken <small>uit het pakket</small></h3>
                <ul className={s.lijst}>{v.werkafspraken.map(tekstRij)}</ul>
              </section>
            )}

            {totaal && totaal.regels > 0 && (
              <div className={s.totaal}>
                <span>Totaal ex btw <small>actuele prijzen</small></span>
                <strong className="bedrag">{formatEuro(totaal.verkoop)}</strong>
              </div>
            )}
            {totaal && totaal.zonderPrijs > 0 && (
              <p className={s.gedempt}>Nog {totaal.zonderPrijs} {totaal.zonderPrijs === 1 ? 'prijs' : 'prijzen'} invullen in de offerte; tot dan blijft versturen geblokkeerd.</p>
            )}

            {stand.concept ? (
              <fieldset className={s.keuze}>
                <legend className={s.kop}>Er is al een concept voor dit project</legend>
                <label className={s.keuzeOptie}>
                  <input type="radio" name="schouwing-modus" checked={modus === 'toevoegen'} onChange={() => setModus('toevoegen')} />
                  <span><strong>Toevoegen aan concept {stand.concept.nummer}</strong>
                    <small>Alleen toevoegen; wat er al staat, blijft staan en dubbele teksten worden overgeslagen.</small></span>
                </label>
                <label className={s.keuzeOptie}>
                  <input type="radio" name="schouwing-modus" checked={modus === 'nieuw'} onChange={() => setModus('nieuw')} />
                  <span><strong>Nieuwe offerte</strong>
                    <small>{stand.concept.nummer} vervalt en krijgt de status &quot;Vervangen&quot;.</small></span>
                </label>
              </fieldset>
            ) : stand.verstuurd ? (
              <Melding soort="waarschuwing" titel={`${stand.verstuurd.nummer} is al verstuurd.`}>
                Die offerte wordt niet aangepast. Er komt een nieuwe concept-offerte; {stand.verstuurd.nummer} krijgt de status
                &quot;Vervangen&quot; en kan door de klant niet meer getekend worden.
              </Melding>
            ) : stand.getekend ? (
              <Melding soort="waarschuwing">
                Dit project heeft al een getekende offerte ({stand.getekend.nummer}). Die blijft staan; je maakt een aparte offerte.
              </Melding>
            ) : (
              <p className={s.gedempt}>Er komt een nieuwe concept-offerte voor dit project. Je controleert hem daarna zelf voor je verstuurt.</p>
            )}
            {fout && <Melding soort="fout">{fout}</Melding>}
          </>
        )}
      </div>
    </Venster>
  )
}
