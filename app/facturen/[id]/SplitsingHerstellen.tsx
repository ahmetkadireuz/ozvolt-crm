'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { formatEuro } from '@/lib/utils'
import type { SplitsingControle } from '@/lib/facturen'

/** Waarschuwing als de voorschotfactuur niet (meer) precies de helft is, met herstel in één stap. */
export default function SplitsingHerstellen({ factuurId, controle }: { factuurId: number; controle: SplitsingControle }) {
  const router = useRouter()
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState<string | null>(null)

  // Vooraf laten zien wat er verandert: "F26006: € 1.899,70 → € 968,00; F26007 is al betaald en blijft ongewijzigd"
  const samenvatting = [
    ...controle.wijzigingen.map(w => `${w.nummer}: ${formatEuro(w.van)} → ${formatEuro(w.naar)}`),
    ...controle.ongewijzigd.map(o => `${o.nummer} ${o.reden} en blijft ongewijzigd`),
  ].join('; ') || `Voorschotfactuur ${controle.voorschotNummer} wordt ${formatEuro(controle.voorschotWordt)} en eindfactuur ${controle.eindNummer} krijgt alle regels minus dat voorschot`
  const deelsVast = controle.ongewijzigd.length > 0
  const isHelft = Math.abs(controle.voorschotWordt - controle.voorschotHoort) < 0.005

  const credit = controle.viaCreditnota

  async function herstel() {
    if (!confirm(credit
      ? `Splitsing herstellen?\n\n${samenvatting}.\n\nFactuur ${credit.nummer} is al verstuurd en wordt niet overschreven: hij wordt gecrediteerd (creditnota) en er komt een nieuwe factuur met het juiste bedrag. Beide gaan naar Moneybird.`
      : `Splitsing herstellen?\n\n${samenvatting}.\n\nEen eerder aangemaakte Tikkie voor het oude bedrag wordt niet meer getoond (er komt geen nieuwe Tikkie).`)) return
    setBezig(true)
    setFout(null)
    const res = await fetch(`/api/facturen/${factuurId}/50-50`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ herstel: true }),
    })
    const data = await res.json().catch(() => ({}))
    setBezig(false)
    if (!res.ok) { setFout(data?.error ?? 'Herstellen mislukt'); return }
    if (data?.naar) router.push(`/facturen/${data.naar}`)
    else router.refresh()
  }

  return (
    <div className="alert alert-warn">
      <strong>De splitsing klopt niet meer.</strong>{' '}
      {deelsVast ? (
        <>
          Voorschotfactuur {controle.voorschotNummer} staat op {formatEuro(controle.voorschotNu)} incl. btw, maar op
          eindfactuur {controle.eindNummer} is {formatEuro(controle.aftrekNu)} als voorschot afgetrokken.
        </>
      ) : (
        <>
          Voorschotfactuur {controle.voorschotNummer} staat op {formatEuro(controle.voorschotNu)} incl. btw, maar hoort{' '}
          {formatEuro(controle.voorschotHoort)} (50%) te zijn
          {Math.abs(controle.aftrekNu - controle.voorschotHoort) >= 0.005
            ? <>; op eindfactuur {controle.eindNummer} is {formatEuro(controle.aftrekNu)} als voorschot afgetrokken.</>
            : '.'}
        </>
      )}
      {!controle.blokkade && deelsVast && (
        <div style={{ fontWeight: 400, marginTop: 6 }}>
          Herstel: {samenvatting}{credit ? ` — via een creditnota op ${credit.nummer} en een nieuwe factuur` : ''}.
          {!isHelft && <> Dat is niet precies 50% ({formatEuro(controle.voorschotHoort)}), maar zo zijn beide facturen samen weer het volledige bedrag.</>}
        </div>
      )}
      {controle.blokkade ? (
        <div style={{ fontWeight: 400, marginTop: 6 }}>Automatisch herstellen kan niet: {controle.blokkade}.</div>
      ) : (
        <div style={{ marginTop: 10 }}>
          <button type="button" className="btn btn-primary btn-sm" onClick={herstel} disabled={bezig}>
            {bezig ? 'Herstellen…' : 'Splitsing herstellen'}
          </button>
        </div>
      )}
      {fout && <div style={{ marginTop: 8, fontWeight: 400 }}>{fout}</div>}
    </div>
  )
}
