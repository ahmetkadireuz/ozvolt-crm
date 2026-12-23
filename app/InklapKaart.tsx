'use client'

import { useEffect, useId, useState, type ReactNode } from 'react'
import Icon from '@/components/Icon'

/* Kaart op Vandaag die op de telefoon in- en uitklapt (ontwerp: Geld). Op de laptop altijd open.
   De keuze wordt per gebruiker onthouden in localStorage, met try/catch: privémodus of een
   volle opslag mag de pagina niet breken. */

const sleutelVoor = (gebruiker: string, kaart: string) => `ozvolt:vandaag:ingeklapt:${gebruiker || 'eigenaar'}:${kaart}`

export default function InklapKaart({ id, kaart, gebruiker, titel, rechts, className = '', children }: {
  id?: string
  /** Vaste naam van de kaart, bv. 'geld' */
  kaart: string
  gebruiker: string
  titel: ReactNode
  /** Rechts in de kopregel, bv. het label "alleen jij" */
  rechts?: ReactNode
  className?: string
  children: ReactNode
}) {
  const kopId = useId()
  const inhoudId = useId()
  const [ingeklapt, setIngeklapt] = useState(false)

  useEffect(() => {
    try { setIngeklapt(localStorage.getItem(sleutelVoor(gebruiker, kaart)) === '1') } catch { /* geen opslag */ }
  }, [gebruiker, kaart])

  function wissel() {
    const nieuw = !ingeklapt
    setIngeklapt(nieuw)
    try {
      if (nieuw) localStorage.setItem(sleutelVoor(gebruiker, kaart), '1')
      else localStorage.removeItem(sleutelVoor(gebruiker, kaart))
    } catch { /* geen opslag */ }
  }

  return (
    <section id={id} aria-labelledby={kopId} className={`vd-kaart vd-inklapbaar ${className}`.trim()} data-ingeklapt={ingeklapt ? '' : undefined}>
      <div className="vd-kaart-kopregel">
        <h2 id={kopId} className="vd-kaart-kop">{titel}</h2>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          {rechts}
          <button type="button" className="vd-inklap" onClick={wissel} aria-expanded={!ingeklapt} aria-controls={inhoudId}
            aria-label={ingeklapt ? 'Uitklappen' : 'Inklappen'}>
            <Icon name="chevron-right" size={18} />
          </button>
        </span>
      </div>
      <div id={inhoudId} className="vd-inklap-inhoud">{children}</div>
    </section>
  )
}
