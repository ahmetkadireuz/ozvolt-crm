'use client'

import Link from 'next/link'
import { useId, type ComponentProps, type ReactNode } from 'react'
import s from './ui.module.css'

export type KnopSoort = 'primair' | 'secundair' | 'rustig' | 'zacht' | 'gevaar' | 'tekst'

const SOORT_KLASSE: Record<KnopSoort, string> = {
  primair: s.primair, secundair: s.secundair, rustig: s.rustig, zacht: s.zacht, gevaar: s.gevaar, tekst: s.tekst,
}

/** Klassen van een knop, voor elementen die zelf een knop tekenen (bv. WhatsAppKnop, PortaalOpenKnop). */
export function knopKlasse(soort: KnopSoort = 'secundair', opties: { breed?: boolean; extra?: string } = {}) {
  return [s.knop, SOORT_KLASSE[soort], opties.breed ? s.breed : '', opties.extra ?? ''].filter(Boolean).join(' ')
}

type KnopProps = Omit<ComponentProps<'button'>, 'children'> & {
  soort?: KnopSoort
  /** Bezig: draaiertje, niet klikbaar, aria-busy */
  bezig?: boolean
  /** Tekst tijdens bezig (anders blijft de gewone tekst staan) */
  bezigTekst?: ReactNode
  /** Waarom de knop uit staat. Verplicht te overwegen bij disabled: komt als title én als hulptekst onder de knop. */
  uitReden?: string | null
  /** Reden alleen als title (geen zichtbare regel onder de knop) */
  redenAlleenTitel?: boolean
  breed?: boolean
  icoon?: ReactNode
  children: ReactNode
}

/**
 * Knop — primair (één per scherm), secundair, rustig, zacht, gevaar of tekst.
 * Minimaal 44 px hoog. Uit (disabled) toont altijd een reden als die is meegegeven.
 */
export default function Knop({
  soort = 'secundair', bezig = false, bezigTekst, uitReden, redenAlleenTitel = false, breed = false, icoon,
  className, disabled, type = 'button', title, children, ...rest
}: KnopProps) {
  const redenId = useId()
  const uit = !!disabled || bezig
  const toonReden = !!disabled && !bezig && !!uitReden
  const knop = (
    <button
      {...rest}
      type={type}
      disabled={uit}
      aria-busy={bezig || undefined}
      title={toonReden ? uitReden! : title}
      aria-describedby={toonReden && !redenAlleenTitel ? redenId : rest['aria-describedby']}
      className={knopKlasse(soort, { breed, extra: [bezig ? s.bezig : '', className ?? ''].join(' ').trim() })}
    >
      {bezig ? <span className={s.draaier} aria-hidden="true" /> : icoon}
      {bezig && bezigTekst ? bezigTekst : children}
    </button>
  )
  if (!toonReden || redenAlleenTitel) return knop
  return (
    <span style={{ display: breed ? 'block' : 'inline-block' }}>
      {knop}
      <span id={redenId} className={s.knopHulp}>{uitReden}</span>
    </span>
  )
}

/** Link in de vorm van een knop (navigatie, PDF openen). */
export function KnopLink({ soort = 'secundair', breed = false, icoon, className, children, ...rest }:
  ComponentProps<typeof Link> & { soort?: KnopSoort; breed?: boolean; icoon?: ReactNode }) {
  return (
    <Link {...rest} className={knopKlasse(soort, { breed, extra: className })}>
      {icoon}
      {children}
    </Link>
  )
}
