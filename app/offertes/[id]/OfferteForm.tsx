'use client'

import { useEffect, useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import RegelEditor from '@/components/RegelEditor'
import WerkafsprakenEditor, { type WaItem, type Bijlage } from '@/components/WerkafsprakenEditor'
import UitgangspuntenOptiesEditor from '@/components/UitgangspuntenOptiesEditor'
import ThuisbatterijEditor, { naarRuw, type BatterijStandaard } from '@/components/ThuisbatterijEditor'
import { berekenTotalen } from '@/lib/utils'
import { batterijIngevuld, leesBatterij } from '@/lib/thuisbatterij'
import { Knop, Melding, Tekstvak } from '@/components/ui'
import PakketInvoegen from '@/components/PakketInvoegen'
import { invoegSamenvatting, leesPakketIds, pakketInvoegen, type Pakket } from '@/lib/pakketten-shared'
import { parseUoItems, vervangSoort, type UoItem } from '@/lib/uitgangspunten'
import type { RegelItem } from '@/lib/utils'
import { formatTijd } from '@/lib/tijd'
import s from './editor.module.css'

/** Id van het formulier: knoppen en velden in de zijbalk/onderbalk horen er via form="…" bij. */
export const OFFERTE_FORM_ID = 'offerte-form'

export type OpslaanStatus = { bezig: boolean; om: string | null; fout: string | null }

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
  // Bij "Standaard invullen" worden regels en blok opnieuw neergezet (nieuwe key = verse editor)
  const [versie, setVersie] = useState(0)
  const [regelVersie, setRegelVersie] = useState(0)
  const [batterijBegin, setBatterijBegin] = useState<unknown>(offerte.batterij)
  const [regelsBegin, setRegelsBegin] = useState<RegelItem[]>(offerte.regels ?? [])

  /** Blok Thuisbatterij uit de standaard; btw-teruggaaf aan zonder bedrag = de btw van deze regels als indicatie */
  function batterijUitStandaard(st: BatterijStandaard, metRegels: RegelItem[]) {
    const ruw = naarRuw(st.batterij)
    if (ruw.btw?.aan && !ruw.btw.teruggaaf) {
      const btw = berekenTotalen(metRegels, kortingPct, btwPct).btw
      if (btw > 0) ruw.btw.teruggaaf = String(Math.round(btw * 100) / 100).replace('.', ',')
    }
    return ruw
  }

  function standaardToepassen(st: BatterijStandaard) {
    const nieuweRegels: RegelItem[] = (st.regels ?? []).map(r => ({ ...r }))
    const ruw = batterijUitStandaard(st, nieuweRegels)
    wijziging()
    setRegels(nieuweRegels); setRegelsBegin(nieuweRegels)
    setBatterij(ruw); setBatterijBegin(ruw)
    setVersie(v => v + 1)
  }

  // Aantal modules gewijzigd: de regel van die batterijmodule krijgt hetzelfde aantal
  function batterijGewijzigd(ruw: Record<string, any>) {
    wijziging()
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

  // ── Uit pakket… ──
  // Regels, uitgangspunten/opties en werkafspraken worden toegevoegd (nooit vervangen); het blok Thuisbatterij
  // alleen als het nog leeg is. pakket_ids is intern (statistiek) en komt nooit bij de klant of in de PDF.
  type PakketStand = {
    regels: RegelItem[]; uoItems: UoItem[]; waItems: WaItem[]
    batterij: Record<string, any> | undefined; batterijBegin: unknown; pakketIds: number[]; pakketIdsGewijzigd: boolean
  }
  const [pakketOpen, setPakketOpen] = useState(false)
  const [pakketIds, setPakketIds] = useState<number[]>(() => leesPakketIds(offerte.pakket_ids))
  const [pakketIdsGewijzigd, setPakketIdsGewijzigd] = useState(false)
  const [pakketMelding, setPakketMelding] = useState<string | null>(null)
  const [pakketFout, setPakketFout] = useState<string | null>(null)
  // Ongedaan maken werkt tot de volgende wijziging
  const [vorigeStand, setVorigeStand] = useState<PakketStand | null>(null)
  const [tekstVersie, setTekstVersie] = useState(0)
  function wijziging() { setVorigeStand(null) }

  async function pakketToevoegen(pakket: Pakket, aantallen: Record<number, number>) {
    setPakketFout(null)
    const res = pakketInvoegen({ pakket, aantallen, regels, uoItems, waItems })
    const vorig: PakketStand = { regels, uoItems, waItems, batterij, batterijBegin, pakketIds, pakketIdsGewijzigd }
    // Thuisbatterij-blok alleen aanzetten als het nog leeg is (bestaande invulling nooit overschrijven)
    let nieuweBatterij: Record<string, any> | null = null
    if (pakket.blok === 'thuisbatterij' && !batterijIngevuld(leesBatterij(batterij ?? batterijBegin))) {
      try {
        const r = await fetch('/api/instellingen/batterij-standaard', { cache: 'no-store' })
        const data = await r.json().catch(() => ({}))
        if (r.ok && data?.standaard?.batterij) {
          nieuweBatterij = batterijUitStandaard(data.standaard, res.regels)
          // Aantal modules = aantal van de moduleregel uit het pakket
          const moduleRegel = res.nieuweRegels.find(x => x.product_id != null && Number(x.product_id) === Number(nieuweBatterij!.module_id))
          if (moduleRegel && Number(moduleRegel.aantal) >= 1) nieuweBatterij.modules = String(moduleRegel.aantal)
        }
      } catch { /* blok blijft uit; regels en teksten komen er wel in */ }
      if (!nieuweBatterij) setPakketFout('Het blok Thuisbatterij kon niet worden ingevuld (geen batterijstandaard). De regels en teksten zijn wel toegevoegd.')
    }
    setRegels(res.regels); setRegelsBegin(res.regels)
    setUoItems(res.uoItems)
    setWaItems(res.waItems)
    // Ook bij een ongewijzigd blok: de editor wordt opnieuw opgebouwd, dus de huidige invulling als begin
    if (nieuweBatterij) { setBatterij(nieuweBatterij); setBatterijBegin(nieuweBatterij) }
    else if (batterij !== undefined) setBatterijBegin(batterij)
    setPakketIds([...pakketIds, pakket.id]); setPakketIdsGewijzigd(true)
    setVersie(v => v + 1); setTekstVersie(v => v + 1)
    setPakketMelding(`Pakket '${pakket.naam}' toegevoegd: ${invoegSamenvatting(res)}.`)
    setVorigeStand(vorig)
    setPakketOpen(false)
  }

  function pakketOngedaan() {
    const v = vorigeStand
    if (!v) return
    setRegels(v.regels); setRegelsBegin(v.regels)
    setUoItems(v.uoItems); setWaItems(v.waItems)
    setBatterij(v.batterij); setBatterijBegin(v.batterij ?? v.batterijBegin)
    setPakketIds(v.pakketIds); setPakketIdsGewijzigd(v.pakketIdsGewijzigd)
    setVersie(x => x + 1); setTekstVersie(x => x + 1)
    setVorigeStand(null); setPakketFout(null)
    setPakketMelding('Pakket ongedaan gemaakt.')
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
        // Intern (statistiek), alleen als er een pakket is ingevoegd of ongedaan gemaakt
        ...(pakketIdsGewijzigd ? { pakket_ids: pakketIds } : {}),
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

  const batterijOpen = batterijIngevuld(leesBatterij(batterij ?? batterijBegin))

  return (
    <>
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
        {pakketMelding && (
          <Melding soort="succes" onSluit={() => setPakketMelding(null)} style={{ marginBottom: 12 }}>
            {pakketMelding}
            {vorigeStand && <>{' '}<Knop soort="tekst" onClick={pakketOngedaan}>Ongedaan maken</Knop></>}
          </Melding>
        )}
        {pakketFout && <Melding soort="waarschuwing" onSluit={() => setPakketFout(null)} style={{ marginBottom: 12 }}>{pakketFout}</Melding>}
        <RegelEditor
          key={`regels-${versie}-${regelVersie}`}
          initialRegels={regelsBegin}
          kortingBedrag={kortingPct}
          btwPct={btwPct}
          onChange={(r, k, b) => { wijziging(); setRegels(r); setKortingPct(k); setBtwPct(b) }}
          onFout={setRegelFout}
          productKiezer
          toonMarge={eigenaar}
          weergave="offerte"
          onUitPakket={vergrendeld || vervangen ? undefined : () => setPakketOpen(true)}
        />
      </section>

      <details className={`${s.kaart} ${s.inklap}`} data-paneel="regels" open={batterijOpen}>
        <summary>Thuisbatterij{batterijOpen && <small>uitgewerkt</small>}</summary>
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
          key={`opties-${tekstVersie}`}
          soort="optie"
          initialItems={opties}
          btwPct={btwPct}
          disabled={vergrendeld}
          onChange={lijst => { wijziging(); setUoItems(alles => vervangSoort(alles, 'optie', lijst)) }}
        />
      </section>

      <section className={s.kaart} data-paneel="afspraken" aria-labelledby="kop-afspraken">
        <h2 id="kop-afspraken" className={s.kaartKop}>Werkafspraken</h2>
        <p className={s.kaartUitleg}>Wat doet Ozvolt, wat doet de klant?</p>
        <WerkafsprakenEditor
          key={`wa-${tekstVersie}`}
          initialItems={waItems}
          initialBijlagen={bijlagen}
          offerteId={offerteId}
          showBijlagen={false}
          onChange={(items, bijen) => { wijziging(); setWaItems(items); setBijlagen(bijen) }}
        />
        <hr className={s.scheiding} />
        <h2 className={s.kaartKop}>Uitgangspunten</h2>
        <p className={s.kaartUitleg}>Waar de prijs van uitgaat, zoals de klant het leest.</p>
        <UitgangspuntenOptiesEditor
          key={`uitgangspunten-${tekstVersie}`}
          soort="uitgangspunt"
          initialItems={uitgangspunten}
          btwPct={btwPct}
          disabled={vergrendeld}
          onChange={lijst => { wijziging(); setUoItems(alles => vervangSoort(alles, 'uitgangspunt', lijst)) }}
        />
      </section>

      <details className={`${s.kaart} ${s.inklap}`} data-paneel="afspraken" open={!!offerte.notities}>
        <summary>Interne notitie<small>alleen voor Ozvolt</small></summary>
        <Tekstvak name="notities" aria-label="Interne notitie (alleen voor Ozvolt)" defaultValue={offerte.notities ?? ''} rows={3} />
      </details>
    </form>
    {!vergrendeld && !vervangen && (
      <PakketInvoegen open={pakketOpen} onSluit={() => setPakketOpen(false)} onInvoegen={pakketToevoegen} toonMarge={eigenaar} />
    )}
    </>
  )
}
