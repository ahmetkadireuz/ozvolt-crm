'use client'

import { useId, type ReactNode } from 'react'
import BedragInput, { bedragFout } from '@/components/BedragInput'
import s from './ui.module.css'

/**
 * BedragVeld — BedragInput (parser uit lib/bedrag.ts) met label, € ervoor, hulptekst en foutmelding.
 * Accepteert 1.234,56 · 1234,56 · 1234.56. Negatief alleen met `negatiefToegestaan`
 * (een korting is dus nooit negatief: "Korting mag niet negatief zijn").
 */
export default function BedragVeld({
  label, waarde, onWijzig, naam, hulp, extraFout, min, max, negatiefToegestaan = false, verborgenLabel = false,
  disabled, required, placeholder, name, className, id: eigenId,
}: {
  label: ReactNode
  /** De tekst zoals getypt */
  waarde: string
  onWijzig: (tekst: string, getal: number | null, geldig: boolean) => void
  /** Naam in de foutmelding, bv. "Prijs" of "Korting" (standaard: het label als dat tekst is) */
  naam?: string
  hulp?: ReactNode
  extraFout?: string | null
  min?: number
  max?: number
  negatiefToegestaan?: boolean
  verborgenLabel?: boolean
  disabled?: boolean
  required?: boolean
  placeholder?: string
  /** Verborgen veld met het genormaliseerde getal voor FormData */
  name?: string
  className?: string
  id?: string
}) {
  const auto = useId()
  const id = eigenId ?? `bedrag-${auto}`
  const naamInFout = naam ?? (typeof label === 'string' ? label : 'Bedrag')
  const fout = bedragFout(waarde, { min, max, negatiefToegestaan, naam: naamInFout, required }) ?? extraFout ?? null
  // Zelfde moment als BedragInput: pas tonen als er iets staat (of de fout van buiten komt)
  const toonFout = !!fout && (waarde.trim() !== '' || !!extraFout)
  const hulpId = `${id}-hulp`
  const foutId = `${id}-fout`

  return (
    <div className={[s.veld, className ?? ''].join(' ').trim()}>
      <label htmlFor={id} className={verborgenLabel ? s.srOnly : s.label}>{label}</label>
      <div className={s.bedragRij}>
        <span className={s.euro} aria-hidden="true">€</span>
        <BedragInput
          id={id}
          className={`${s.invoer} ${s.bedragInvoer}`}
          value={waarde}
          onChange={onWijzig}
          naam={naamInFout}
          min={min}
          max={max}
          negatiefToegestaan={negatiefToegestaan}
          extraFout={extraFout}
          disabled={disabled}
          required={required}
          placeholder={placeholder}
          name={name}
          foutVerbergen
          aria-describedby={[hulp ? hulpId : null, toonFout ? foutId : null].filter(Boolean).join(' ') || undefined}
        />
      </div>
      {hulp && <span id={hulpId} className={toonFout ? s.srOnly : s.hulp}>{hulp}</span>}
      {toonFout && <span id={foutId} className={s.fout} role="alert">{fout}</span>}
    </div>
  )
}
