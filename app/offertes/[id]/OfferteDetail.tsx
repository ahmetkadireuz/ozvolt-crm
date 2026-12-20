'use client'

import { useCallback, useMemo, useState } from 'react'
import OfferteForm from './OfferteForm'
import OfferteActions from './OfferteActions'
import { berekenTotalen, type RegelItem } from '@/lib/utils'

/**
 * Editor + zijbalk samen, zodat het totaal bovenaan live meerekent tijdens het typen
 * (eerder bleef het op het opgeslagen bedrag staan, bij een nieuwe offerte € 0,00 tot opslaan).
 */
export default function OfferteDetail(props: {
  offerte: any; offerteId: number; eigenaar: boolean
  totalen: ReturnType<typeof berekenTotalen>
  acceptUrl: string | null; facturen: any[]; afspraken: any[]; idealAan: boolean
  verzendFouten: { fout: string | null; op: string; ontvanger: string | null }[]
}) {
  const { offerte, offerteId, eigenaar, totalen, ...rest } = props
  const [live, setLive] = useState<{ regels: RegelItem[]; korting: number; btw: number } | null>(null)
  const onLive = useCallback((regels: RegelItem[], korting: number, btw: number) => setLive({ regels, korting, btw }), [])

  const liveTotalen = useMemo(() => live ? berekenTotalen(live.regels, live.korting, live.btw) : totalen, [live, totalen])
  const r2 = (n: number) => Math.round(n * 100) / 100
  const nietOpgeslagen = !!live && r2(liveTotalen.inclBtw) !== r2(totalen.inclBtw)

  return (
    <div className="doc-grid">
      <OfferteForm offerte={offerte} offerteId={offerteId} eigenaar={eigenaar} onLive={onLive} />
      <OfferteActions
        offerte={offerte}
        offerteId={offerteId}
        totalen={liveTotalen}
        opgeslagenTotalen={totalen}
        nietOpgeslagen={nietOpgeslagen}
        liveBtw={live?.btw}
        liveKorting={live?.korting}
        {...rest}
      />
    </div>
  )
}
