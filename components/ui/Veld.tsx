'use client'

import { cloneElement, isValidElement, useId, type ComponentProps, type ReactElement, type ReactNode } from 'react'
import s from './ui.module.css'

type VeldKind = ReactElement<{ id?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean | 'true' | 'false' }>

/**
 * Veld — label, hulptekst en foutmelding rond één invoerelement.
 * Het kind krijgt automatisch id, aria-describedby (hulp + fout) en aria-invalid.
 *
 *   <Veld label="Omschrijving" hulp="Zoals de klant het leest"><Invoer value=… /></Veld>
 */
export default function Veld({ label, hulp, fout, children, className, verborgenLabel = false, id: eigenId }: {
  label: ReactNode
  hulp?: ReactNode
  fout?: string | null
  children: VeldKind
  className?: string
  /** Label alleen voor schermlezers (bv. in een tabelcel met kolomkop) */
  verborgenLabel?: boolean
  id?: string
}) {
  const auto = useId()
  const id = eigenId ?? children.props.id ?? `veld-${auto}`
  const hulpId = `${id}-hulp`
  const foutId = `${id}-fout`
  const beschreven = [children.props['aria-describedby'], hulp ? hulpId : null, fout ? foutId : null].filter(Boolean).join(' ') || undefined
  const kind = isValidElement(children)
    ? cloneElement(children, { id, 'aria-describedby': beschreven, 'aria-invalid': fout ? true : children.props['aria-invalid'] })
    : children

  return (
    <div className={[s.veld, className ?? ''].join(' ').trim()}>
      <label htmlFor={id} className={verborgenLabel ? s.srOnly : s.label}>{label}</label>
      {kind}
      {hulp && !fout && <span id={hulpId} className={s.hulp}>{hulp}</span>}
      {hulp && fout && <span id={hulpId} className={s.srOnly}>{hulp}</span>}
      {fout && <span id={foutId} className={s.fout} role="alert">{fout}</span>}
    </div>
  )
}

/** Tekstinvoer in de stijl van de bouwstenen */
export function Invoer({ className, ...rest }: ComponentProps<'input'>) {
  return <input {...rest} className={[s.invoer, className ?? ''].join(' ').trim()} />
}

/** Keuzelijst (select) in de stijl van de bouwstenen */
export function Keuzelijst({ className, ...rest }: ComponentProps<'select'>) {
  return <select {...rest} className={[s.invoer, className ?? ''].join(' ').trim()} />
}

/** Meerregelige tekst in de stijl van de bouwstenen */
export function Tekstvak({ className, ...rest }: ComponentProps<'textarea'>) {
  return <textarea {...rest} className={[s.invoer, className ?? ''].join(' ').trim()} />
}

/** Klasse voor invoer die niet via Invoer loopt (bv. BedragInput) */
export const invoerKlasse = s.invoer
