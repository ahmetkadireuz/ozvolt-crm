'use client'

import { useEffect, useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import RegelEditor from '@/components/RegelEditor'
import WerkafsprakenEditor, { type WaItem, type Bijlage } from '@/components/WerkafsprakenEditor'
import UitgangspuntenOptiesEditor from '@/components/UitgangspuntenOptiesEditor'
import ThuisbatterijEditor, { naarRuw, type BatterijStandaard } from '@/components/ThuisbatterijEditor'
import { berekenTotalen } from '@/lib/utils'
import { batterijIngevuld, leesBatterij } from '@/lib/thuisbatterij'
import { Melding, Tekstvak } from '@/components/ui'
import { parseUoItems, type UoItem, type UoSoort } from '@/lib/uitgangspunten'
import type { RegelItem } from '@/lib/utils'
import { formatTijd } from '@/lib/tijd'
import s from './editor.module.css'

/** Id van het formulier: knoppen en velden in de zijbalk/onderbalk horen er via form="…" bij. */
export const OFFERTE_FORM_ID = 'offerte-form'

export type OpslaanStatus = { bezig: boolean; om: string | null; fout: string | null }

/**
 * Vervangt de items van één soort door `nieuw`, op hun oude plekken in de lijst
 * (zo verandert de opgeslagen volgorde niet als je in één sectie werkt).
 */
function vervangSoort(alles: UoItem[], soort: UoSoort, nieuw: UoItem[]): UoItem[] {
  const isSoort = (i: UoItem) => (soort === 'optie' ? i.soort === 'optie' : i.soort !== 'optie')
  const rest = [...nieuw]
  const uit: UoItem[] = []
  for (const item of alles) {
    if (!isSoort(item)) uit.push(item)
    else if (rest.length) uit.push(rest.shift()!)
  }
  return [...uit, ...rest]
}

export default function OfferteForm({ offerte, offerteId, eigenaar = false, onLive, onOpslaan }: {
  offerte: any; offerteId: number; eigenaar?: boolean
  /** Live meerekenen: regels/korting/btw zoals ze nu in de editor staan (nog niet opgeslagen) */
  onLive?: (regels: RegelItem[], korting: number, btw: number) => void
  /** Opslaan-status voor de knoppen in de zijbalk/onderbalk */
  onOpslaan?: (status: OpslaanStatus) => void
}) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [opgeslagenOm, setOpgeslagenOm] = useState<string | null>(null)
  const [regels, setRegels] = useState<RegelItem[]>(offerte.regels ?? [])
  const [kortingPct, setKortingPct] = useState(Number(offerte.korting_pct))
  const [btwPct, setBtwPct] = useState(Number(offerte.btw_pct))
  const [waItems, setWaItems] = useState<WaItem[]>(offerte.wa_items ?? [])
  const [uoItems, setUoItems] = useState<UoItem[]>(() => parseUoItems(offerte.uo_items))
  const [bijlagen, setBijlagen] = useState<Bijlage[]>(offerte.bijlagen ?? [])
  // Alleen meesturen als het blok Thuisbatterij is aangeraakt
  const [batterij, setBatterij] = useState<Record<string, any> | undefined>(undefined)
  const batterijGevuld = batterijIngevuld(leesBatterij(offerte.batterij))
  // Bij "Standaard invullen" worden regels en blok opnieuw neergezet (nieuwe key = verse editor)
  const [versie, setVersie] = useState(0)
  const [regelVersie, setRegelVersie] = useState(0)
  const [batterijBegin, setBatterijBegin] = useState<unknown>(offerte.batterij)
  const [regelsBegin, setRegelsBegin] = useState<RegelItem[]>(offerte.regels ?? [])

  function standaardToepassen(st: BatterijStandaard) {
    const nieuweRegels: RegelItem[] = (st.regels ?? []).map(r => ({ ...r }))
    const ruw = naarRuw(st.batterij)
    // Btw-teruggaaf aan zonder bedrag: de btw van deze regels als indicatie
    if (ruw.btw?.aan && !ruw.btw.teruggaaf) {
      const btw = berekenTotalen(nieuweRegels, kortingPct, btwPct).btw
      if (btw > 0) ruw.btw.teruggaaf = String(Math.round(btw * 100) / 100).replace('.', ',')
    }
    setRegels(nieuweRegels); setRegelsBegin(nieuweRegels)
    setBatterij(ruw); setBatterijBegin(ruw)
    setVersie(v => v + 1)
  }

  // Aantal modules gewijzigd: de regel van die batterijmodule krijgt hetzelfde aantal
  function batterijGewijzigd(ruw: Record<string, any>) {
    setBatterij(ruw)
    const moduleId = Number(ruw.module_id)
    const aantal = parseInt(String(ruw.modules ?? ''))
    if (!moduleId || !aantal || aantal < 1) return
    const i = regels.findIndex(r => Number(r.product_id) === moduleId)
    if (i < 0 || Number(regels[i].aantal) === aantal) return
    const nieuw = regels.map((r, j) => (j === i ? { ...r, aantal } : r))
    setRegels(nieuw); setRegelsBegin(nieuw)
    setRegelVersie(v => v + 1)
  }

  const vergrendeld = !!offerte.accepted_at
  const vervangen = offerte.status === 'vervangen'
  const [melding, setMelding] = useState<string | null>(null)
  const [regelFout, setRegelFout] = useState<string | null>(null)

  useEffect(() => { onLive?.(regels, kortingPct, btwPct) }, [regels, kortingPct, btwPct, onLive])
  useEffect(() => { onOpslaan?.({ bezig: saving, om: opgeslagenOm, fout: vergrendeld ? null : regelFout }) }, [saving, opgeslagenOm, regelFout, vergrendeld, onOpslaan])

  /** true = opgeslagen */
  async function saveForm(fd: FormData): Promise<boolean> {
    // Ongeldig bedrag of korting: niet opslaan (niets stil omzetten naar 0 of € 1,23)
    if (regelFout && !vergrendeld) { setMelding(`Niet opgeslagen — ${regelFout}`); return false }
    const res = await fetch(`/api/offertes/${offerteId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        datum: fd.get('datum'),
        geldig_tot: fd.get('geldig_tot'),
        notities: fd.get('notities'),
        regels,
        korting_pct: kortingPct,
        btw_pct: btwPct,
        wa_items: waItems,
        uo_items: uoItems,
        batterij,
      }),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      setMelding(data?.error ?? 'Opslaan mislukt')
      return false
    }
    setMelding(null)
    setOpgeslagenOm(formatTijd(new Date()))
    return true
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    // "Voorbeeld" (zijbalk/onderbalk) is ook een submit-knop van dit formulier: eerst opslaan, dan de PDF.
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
    const voorbeeld = submitter?.value === 'voorbeeld'
    // Venster meteen openen (Safari op iPhone blokkeert vensters die pas na een netwerkverzoek openen)
    const venster = voorbeeld ? window.open('', '_blank') : null
    setSaving(true)
    const ok = await saveForm(new FormData(e.currentTarget))
    setSaving(false)
    if (voorbeeld) {
      const pdf = `/api/offertes/${offerteId}/pdf`
      if (ok || vergrendeld) {
        if (venster) venster.location.href = pdf
        else window.open(pdf, '_blank')
      } else venster?.close()
    }
    router.refresh()
  }

  const formRef = useRef<HTMLFormElement>(null)
  const opties = uoItems.filter(i => i.soort === 'optie')
  const uitgangspunten = uoItems.filter(i => i.soort !== 'optie')

  return (
    <form id={OFFERTE_FORM_ID} onSubmit={handleSubmit} ref={formRef} className={s.formulier} aria-label="Offerte bewerken">
      {vergrendeld && (
        <Melding soort="succes" titel="Getekend — vergrendeld.">
          Regels, prijzen en korting liggen vast. Alleen de werkafspraken kun je nog bijwerken. Voor andere wijzigingen maak je een nieuwe offerte.
        </Melding>
      )}
      {vervangen && (
        <Melding soort="waarschuwing" titel="Vervangen.">
          Deze offerte is vervangen door een nieuwere versie en kan niet meer getekend of gewijzigd worden.
        </Melding>
      )}
      {melding && !vergrendeld && <Melding soort="fout" onSluit={() => setMelding(null)}>{melding}</Melding>}

      <section className={s.kaart} data-paneel="regels" aria-label="Regels">
        <RegelEditor
          key={`regels-${versie}-${regelVersie}`}
          initialRegels={regelsBegin}
          kortingBedrag={kortingPct}
          btwPct={btwPct}
          onChange={(r, k, b) => { setRegels(r); setKortingPct(k); setBtwPct(b) }}
          onFout={setRegelFout}
          productKiezer
          toonMarge={eigenaar}
          weergave="offerte"
        />
      </section>

      <details className={`${s.kaart} ${s.inklap}`} data-paneel="regels" open={batterijGevuld}>
        <summary>Thuisbatterij{batterijGevuld && <small>uitgewerkt</small>}</summary>
        <ThuisbatterijEditor
          key={`batterij-${versie}`}
          begin={batterijBegin}
          regels={regels}
          kortingBedrag={kortingPct}
          btwPct={btwPct}
          offerteId={offerteId}
          disabled={vergrendeld || vervangen}
          onChange={batterijGewijzigd}
          onStandaard={standaardToepassen}
        />
      </details>

      <section className={s.kaart} data-paneel="opties" aria-labelledby="kop-opties">
        <h2 id="kop-opties" className={s.kaartKop}>Opties voor de klant</h2>
        <p className={s.kaartUitleg}>Opties tellen niet mee in het totaal; de klant ziet ze wel en kan ze aanvinken.</p>
        <UitgangspuntenOptiesEditor
          soort="optie"
          initialItems={opties}
          btwPct={btwPct}
          disabled={vergrendeld}
          onChange={lijst => setUoItems(alles => vervangSoort(alles, 'optie', lijst))}
        />
      </section>

      <section className={s.kaart} data-paneel="afspraken" aria-labelledby="kop-afspraken">
        <h2 id="kop-afspraken" className={s.kaartKop}>Werkafspraken</h2>
        <p className={s.kaartUitleg}>Wat doet Ozvolt, wat doet de klant?</p>
        <WerkafsprakenEditor
          initialItems={waItems}
          initialBijlagen={bijlagen}
          offerteId={offerteId}
          showBijlagen={false}
          onChange={(items, bijen) => { setWaItems(items); setBijlagen(bijen) }}
        />
        <hr className={s.scheiding} />
        <h2 className={s.kaartKop}>Uitgangspunten</h2>
        <p className={s.kaartUitleg}>Waar de prijs van uitgaat, zoals de klant het leest.</p>
        <UitgangspuntenOptiesEditor
          soort="uitgangspunt"
          initialItems={uitgangspunten}
          btwPct={btwPct}
          disabled={vergrendeld}
          onChange={lijst => setUoItems(alles => vervangSoort(alles, 'uitgangspunt', lijst))}
        />
      </section>

      <details className={`${s.kaart} ${s.inklap}`} data-paneel="afspraken" open={!!offerte.notities}>
        <summary>Interne notitie<small>alleen voor Ozvolt</small></summary>
        <Tekstvak name="notities" aria-label="Interne notitie (alleen voor Ozvolt)" defaultValue={offerte.notities ?? ''} rows={3} />
      </details>
    </form>
  )
}
