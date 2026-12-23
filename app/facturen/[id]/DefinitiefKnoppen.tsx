'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Knop, Melding, Venster } from '@/components/ui'
import Icon from '@/components/Icon'

/* ============================================================
   Keuzes van Ahmet (PR #71):
   a. "Definitief maken": concept → vast nummer, factuurdatum vandaag,
      naar Moneybird. Opslaan laat een concept concept.
   b. "Eindfactuur versturen" (50/50, bij oplevering): de eindfactuur
      wordt pas dan definitief (datum vandaag, termijn van de instelling
      voor de eindfactuur) en meteen gemaild.
   ============================================================ */

export const DEFINITIEF_UITLEG =
  'Na definitief maken krijgt de factuur een vast nummer en gaat hij naar Moneybird. Verwijderen kan daarna niet meer, alleen crediteren.'

export function DefinitiefMaken({ factuurId, uitReden }: { factuurId: number; uitReden?: string | null }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState<string | null>(null)
  const [waarschuwing, setWaarschuwing] = useState<string | null>(null)

  async function bevestig() {
    setBezig(true); setFout(null)
    try {
      const res = await fetch(`/api/facturen/${factuurId}/definitief`, { method: 'POST' })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) { setFout(data?.error ?? 'Definitief maken mislukt'); return }
      setOpen(false)
      if (data?.moneybird?.error) setWaarschuwing(`Factuur ${data.factuurnummer} is definitief, maar de Moneybird-sync mislukte: ${data.moneybird.error}. De nachtelijke controle probeert het opnieuw.`)
      router.refresh()
    } finally {
      setBezig(false)
    }
  }

  return (
    <>
      <Knop soort="secundair" breed icoon={<Icon name="check" size={16} />} onClick={() => { setFout(null); setOpen(true) }}
        disabled={!!uitReden} uitReden={uitReden}>
        Definitief maken
      </Knop>
      {waarschuwing && <Melding soort="waarschuwing" onSluit={() => setWaarschuwing(null)} style={{ marginTop: 8 }}>{waarschuwing}</Melding>}
      <Venster open={open} onSluit={() => !bezig && setOpen(false)} titel="Factuur definitief maken?"
        voet={<>
          <Knop soort="rustig" onClick={() => setOpen(false)} disabled={bezig}>Annuleren</Knop>
          <Knop soort="primair" onClick={bevestig} bezig={bezig} bezigTekst="Bezig…">Definitief maken</Knop>
        </>}>
        <p>{DEFINITIEF_UITLEG}</p>
        <p style={{ marginTop: 8, color: 'var(--text-soft)', fontSize: '.85rem' }}>De factuurdatum wordt vandaag; de vervaldatum telt vanaf vandaag.</p>
        {fout && <Melding soort="fout" style={{ marginTop: 12 }}>{fout}</Melding>}
      </Venster>
    </>
  )
}

export type EindfactuurInfo = {
  eindId: number
  /** Nummer of "Concept" */
  label: string
  /** true = nog concept (versturen kan, als er geen blokkade is) */
  concept: boolean
  blokkade: string | null
  termijnDagen: number
  heeftEmail: boolean
}

export function EindfactuurVersturen({ info, compact = false }: { info: EindfactuurInfo; compact?: boolean }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState<string | null>(null)
  const [klaar, setKlaar] = useState<string | null>(null)

  if (!info.concept) return null

  const reden = info.blokkade ?? (info.heeftEmail ? null : 'De klant heeft geen e-mailadres')

  async function bevestig() {
    setBezig(true); setFout(null)
    try {
      const res = await fetch(`/api/facturen/${info.eindId}/versturen`, { method: 'POST' })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.ok) {
        setFout(`Versturen mislukt — de eindfactuur is níet verstuurd.${data?.factuurnummer ? ` Het nummer ${data.factuurnummer} ligt wel vast; probeer het opnieuw.` : ''} ${data?.error ?? ''}`.trim())
        router.refresh()
        return
      }
      setOpen(false)
      setKlaar(`Eindfactuur gemaild naar ${data.naar}.${data?.moneybird?.error ? ` Moneybird-sync mislukt: ${data.moneybird.error} (wordt vannacht opnieuw geprobeerd).` : ''}`)
      router.refresh()
    } finally {
      setBezig(false)
    }
  }

  return (
    <div style={{ marginTop: compact ? 0 : 12 }}>
      <Knop soort="primair" breed icoon={<Icon name="send" size={16} />} onClick={() => { setFout(null); setOpen(true) }}
        disabled={!!reden} uitReden={reden ? `Eindfactuur versturen kan niet: ${reden}` : null}>
        Eindfactuur versturen
      </Knop>
      {!compact && !reden && (
        <p className="zk-uitleg" style={{ marginTop: 6 }}>Bij oplevering. Tot dan blijft de eindfactuur een concept zonder nummer.</p>
      )}
      {klaar && <Melding soort="succes" onSluit={() => setKlaar(null)} style={{ marginTop: 8 }}>{klaar}</Melding>}
      <Venster open={open} onSluit={() => !bezig && setOpen(false)} titel="Eindfactuur versturen?"
        voet={<>
          <Knop soort="rustig" onClick={() => setOpen(false)} disabled={bezig}>Annuleren</Knop>
          <Knop soort="primair" onClick={bevestig} bezig={bezig} bezigTekst="Versturen…">Versturen</Knop>
        </>}>
        <p>De eindfactuur wordt definitief met de factuurdatum van vandaag en een betalingstermijn van {info.termijnDagen} dagen, en gaat per e-mail naar de klant (met pdf).</p>
        <p style={{ marginTop: 8 }}>{DEFINITIEF_UITLEG}</p>
        {fout && <Melding soort="fout" style={{ marginTop: 12 }}>{fout}</Melding>}
      </Venster>
    </div>
  )
}
