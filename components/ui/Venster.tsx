'use client'

import { useEffect, useId, useRef, type ReactNode } from 'react'
import Icon from '@/components/Icon'
import s from './ui.module.css'

const FOCUSBAAR = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Venster — modal op laptop, bottom-sheet op telefoon (< 720 px).
 * Native <dialog> (showModal): de rest van de pagina is inert. Daarbovenop:
 * - focus blijft binnen het venster (Tab / Shift+Tab lopen rond),
 * - Esc sluit (via onSluit), klik op de achtergrond sluit,
 * - de pagina erachter scrolt niet mee,
 * - bij sluiten gaat de focus terug naar waar hij was.
 */
export default function Venster({ open, onSluit, titel, children, voet, beginFocus }: {
  open: boolean
  onSluit: () => void
  titel: ReactNode
  children: ReactNode
  /** Knoppen onderaan (op telefoon binnen bereik van de duim) */
  voet?: ReactNode
  /** Selector binnen het venster dat als eerste focus krijgt (standaard: eerste invoerveld, anders de sluitknop) */
  beginFocus?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titelId = useId()
  const vorigeFocus = useRef<HTMLElement | null>(null)
  const sluitRef = useRef(onSluit)
  useEffect(() => { sluitRef.current = onSluit }, [onSluit])

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      vorigeFocus.current = document.activeElement as HTMLElement | null
      d.showModal()
      const body = document.body
      const oud = { overflow: body.style.overflow, paddingRight: body.style.paddingRight }
      const balk = window.innerWidth - document.documentElement.clientWidth
      body.style.overflow = 'hidden'
      if (balk > 0) body.style.paddingRight = `${balk}px`
      const doel = (beginFocus ? d.querySelector<HTMLElement>(beginFocus) : null)
        ?? d.querySelector<HTMLElement>('input:not([type="hidden"]):not([disabled]), textarea, select')
        ?? d.querySelector<HTMLElement>(FOCUSBAAR)
      doel?.focus()
      return () => {
        body.style.overflow = oud.overflow
        body.style.paddingRight = oud.paddingRight
        if (d.open) d.close()
        vorigeFocus.current?.focus?.()
      }
    }
  }, [open, beginFocus])

  function opToets(e: React.KeyboardEvent<HTMLDialogElement>) {
    if (e.key === 'Escape') { e.preventDefault(); sluitRef.current(); return }
    if (e.key !== 'Tab') return
    const d = ref.current
    if (!d) return
    const lijst = Array.from(d.querySelectorAll<HTMLElement>(FOCUSBAAR)).filter(el => el.offsetParent !== null || el === document.activeElement)
    if (lijst.length === 0) { e.preventDefault(); return }
    const eerste = lijst[0], laatste = lijst[lijst.length - 1]
    if (e.shiftKey && (document.activeElement === eerste || !d.contains(document.activeElement))) { e.preventDefault(); laatste.focus() }
    else if (!e.shiftKey && document.activeElement === laatste) { e.preventDefault(); eerste.focus() }
  }

  return (
    <dialog
      ref={ref}
      className={s.venster}
      aria-labelledby={titelId}
      aria-modal="true"
      onKeyDown={opToets}
      // Esc via de browser (cancel) ook netjes via onSluit, zodat de staat klopt
      onCancel={e => { e.preventDefault(); sluitRef.current() }}
      onClick={e => { if (e.target === ref.current) sluitRef.current() }}
    >
      {open && (
        <>
          <div className={s.greep} aria-hidden="true" />
          <div className={s.vensterKop}>
            <h2 id={titelId} className={s.vensterTitel}>{titel}</h2>
            <button type="button" className={s.vensterSluit} onClick={() => sluitRef.current()} aria-label="Venster sluiten">
              <Icon name="x" size={20} />
            </button>
          </div>
          <div className={s.vensterInhoud}>{children}</div>
          {voet && <div className={s.vensterVoet}>{voet}</div>}
        </>
      )}
    </dialog>
  )
}
