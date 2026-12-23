'use client'

import { useCallback, useMemo, useState, type ReactNode } from 'react'
import OfferteForm, { type OpslaanStatus } from './OfferteForm'
import OfferteActions from './OfferteActions'
import { berekenTotalen, type RegelItem } from '@/lib/utils'
import s from './editor.module.css'

export type EditorTab = 'regels' | 'opties' | 'afspraken' | 'betaling'
const TABS: { id: EditorTab; label: string }[] = [
  { id: 'regels', label: 'Regels' },
  { id: 'opties', label: 'Opties' },
  { id: 'afspraken', label: 'Afspraken' },
  { id: 'betaling', label: 'Betaling' },
]

/** Regels zonder prijs (die kun je niet versturen). */
export function regelsZonderPrijs(regels: RegelItem[]) {
  return regels.filter(r => !Number(r.prijs)).length
}

/**
 * Editor + zijbalk samen, zodat het totaal live meerekent tijdens het typen
 * (eerder bleef het op het opgeslagen bedrag staan, bij een nieuwe offerte € 0,00 tot opslaan).
 *
 * Indeling: laptop twee kolommen (inhoud + sticky zijbalk); telefoon tabs + onderbalk.
 * Elk onderdeel heeft data-paneel="<tab>"; op telefoon toont CSS alleen de gekozen tab
 * (alles blijft gemonteerd, dus niets wat je typte gaat verloren bij wisselen).
 */
export default function OfferteDetail(props: {
  offerte: any; offerteId: number; eigenaar: boolean
  totalen: ReturnType<typeof berekenTotalen>
  acceptUrl: string | null; facturen: any[]; afspraken: any[]; idealAan: boolean
  verzendFouten: { fout: string | null; op: string; ontvanger: string | null }[]
  /** Server-blok "Kosten & marge" (alleen intern), komt onder de inhoud / in de tab Betaling */
  kostenBlok?: ReactNode
  /** Server-blok "Schouwingsfoto's" (alleen intern, geheugensteun), onder de regels */
  fotoBlok?: ReactNode
}) {
  const { offerte, offerteId, eigenaar, totalen, kostenBlok, fotoBlok, ...rest } = props
  const [live, setLive] = useState<{ regels: RegelItem[]; korting: number; btw: number } | null>(null)
  const onLive = useCallback((regels: RegelItem[], korting: number, btw: number) => setLive({ regels, korting, btw }), [])
  const [tab, setTab] = useState<EditorTab>('regels')
  const [opslaan, setOpslaan] = useState<OpslaanStatus>({ bezig: false, om: null, fout: null })

  const liveRegels: RegelItem[] = live?.regels ?? offerte.regels ?? []
  const liveTotalen = useMemo(() => live ? berekenTotalen(live.regels, live.korting, live.btw) : totalen, [live, totalen])
  const r2 = (n: number) => Math.round(n * 100) / 100
  const nietOpgeslagen = !!live && r2(liveTotalen.inclBtw) !== r2(totalen.inclBtw)

  return (
    <div className={s.editor} data-tab={tab}>
      <nav className={s.tabs} aria-label="Onderdelen van de offerte">
        {TABS.map(t => (
          <button key={t.id} type="button" className={s.tab} aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>
      <div className={s.kolommen}>
        <div className={s.hoofd}>
          <OfferteForm offerte={offerte} offerteId={offerteId} eigenaar={eigenaar} onLive={onLive} onOpslaan={setOpslaan} />
          {fotoBlok && <div data-paneel="regels">{fotoBlok}</div>}
          {kostenBlok && <div data-paneel="betaling">{kostenBlok}</div>}
        </div>
        <OfferteActions
          offerte={offerte}
          offerteId={offerteId}
          eigenaar={eigenaar}
          totalen={liveTotalen}
          opgeslagenTotalen={totalen}
          nietOpgeslagen={nietOpgeslagen}
          liveBtw={live?.btw}
          liveKorting={live?.korting}
          liveRegels={liveRegels}
          zonderPrijs={regelsZonderPrijs(liveRegels)}
          opslaan={opslaan}
          {...rest}
        />
      </div>
    </div>
  )
}
