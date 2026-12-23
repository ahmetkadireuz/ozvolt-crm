'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { bedragInvoerTekst, leesBedrag } from '@/lib/bedrag'

/**
 * Invoerveld voor bedragen in Nederlandse notatie (1.234,56 / 1234,56 / 1234.56 / € 1.234,56).
 * De tekst blijft zoals getypt; `onChange` krijgt ook het gelezen getal (null = leeg of ongeldig).
 * Ongeldige invoer: rode rand + melding onder het veld, en het veld is ongeldig voor de browser
 * (setCustomValidity), zodat een gewoon <form> niet verstuurd wordt.
 * Met `name` komt er een verborgen veld bij met het genormaliseerde getal (1234.56) voor FormData.
 */
export default function BedragInput({
  value, onChange, name, min, max, negatiefToegestaan = false, naam = 'Bedrag', extraFout,
  placeholder = '0,00', className = 'form-ctrl', style, id, required, disabled, autoFocus, 'aria-label': ariaLabel,
  formatteerBijVerlaten = true, foutStijl, foutVerbergen = false, 'aria-describedby': beschrijving,
}: {
  value: string
  onChange: (tekst: string, waarde: number | null, geldig: boolean) => void
  name?: string
  min?: number
  max?: number
  negatiefToegestaan?: boolean
  /** Naam in de foutmelding, bv. "Prijs" of "Korting" */
  naam?: string
  /** Extra melding van buiten (bv. "Korting is hoger dan het subtotaal") */
  extraFout?: string | null
  placeholder?: string
  className?: string
  style?: React.CSSProperties
  id?: string
  required?: boolean
  disabled?: boolean
  autoFocus?: boolean
  'aria-label'?: string
  formatteerBijVerlaten?: boolean
  foutStijl?: React.CSSProperties
  /** Foutmelding niet zelf tonen (de omhullende BedragVeld toont hem, in de stijl van de bouwstenen) */
  foutVerbergen?: boolean
  /** Extra beschrijving (bv. hulptekst van BedragVeld) */
  'aria-describedby'?: string
}) {
  const ref = useRef<HTMLInputElement>(null)
  const foutId = useId()
  const [aangeraakt, setAangeraakt] = useState(false)
  const fout = bedragFout(value, { min, max, negatiefToegestaan, naam, required }) ?? extraFout ?? null
  const gelezen = leesBedrag(value, { negatiefToegestaan: true })
  const waarde = gelezen.ok && !gelezen.leeg ? gelezen.waarde : null

  useEffect(() => { ref.current?.setCustomValidity(fout ?? '') }, [fout])

  function wijzig(tekst: string) {
    const r = leesBedrag(tekst, { negatiefToegestaan: true })
    const n = r.ok && !r.leeg ? r.waarde : null
    onChange(tekst, n, !bedragFout(tekst, { min, max, negatiefToegestaan, naam, required }))
  }

  const toonFout = !!fout && (aangeraakt || !!extraFout || value.trim() !== '')
  return (
    <>
      <input
        ref={ref}
        id={id}
        className={className}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        placeholder={placeholder}
        value={value}
        required={required}
        disabled={disabled}
        autoFocus={autoFocus}
        aria-label={ariaLabel}
        aria-invalid={toonFout || undefined}
        aria-describedby={[beschrijving, toonFout && !foutVerbergen ? foutId : null].filter(Boolean).join(' ') || undefined}
        onChange={e => wijzig(e.target.value)}
        onFocus={e => e.target.select()}
        onBlur={() => {
          setAangeraakt(true)
          // Netjes neerzetten (1234,5 → 1.234,50) zodat zichtbaar is wat er is gelezen
          if (formatteerBijVerlaten && waarde !== null && !fout) {
            const netjes = bedragInvoerTekst(waarde)
            if (netjes !== value) onChange(netjes, waarde, true)
          }
        }}
        style={{ ...style, ...(toonFout && !foutVerbergen ? { borderColor: '#dc2626', outlineColor: '#dc2626' } : {}) }}
      />
      {name && <input type="hidden" name={name} value={waarde === null ? '' : String(waarde)} />}
      {toonFout && !foutVerbergen && (
        <span id={foutId} role="alert" style={{ display: 'block', color: '#dc2626', fontSize: '.72rem', marginTop: 3, lineHeight: 1.3, ...foutStijl }}>
          {fout}
        </span>
      )}
    </>
  )
}

/** Melding voor een bedragveld, of null als het goed is. Ook los te gebruiken (bv. vóór opslaan). */
export function bedragFout(tekst: string, opties: { min?: number; max?: number; negatiefToegestaan?: boolean; naam?: string; required?: boolean } = {}): string | null {
  const naam = opties.naam ?? 'Bedrag'
  const r = leesBedrag(tekst, { negatiefToegestaan: opties.negatiefToegestaan, naam })
  if (!r.ok) return r.fout
  if (r.leeg) return opties.required ? `${naam} is verplicht` : null
  if (opties.min !== undefined && r.waarde < opties.min) return `${naam} moet minimaal ${bedragInvoerTekst(opties.min, { kort: true })} zijn`
  if (opties.max !== undefined && r.waarde > opties.max) return `${naam} mag maximaal ${bedragInvoerTekst(opties.max)} zijn`
  return null
}
