'use client'

import { useEffect, useId, useState, type ReactNode } from 'react'
import Icon from '@/components/Icon'

/* Kaart op Vandaag die in- en uitklapt. De keuze wordt per gebruiker onthouden in localStorage
   (met try/catch: privémodus of een volle opslag mag de pagina niet breken). */

const sleutelVoor = (gebruiker: string, kaart: string) => `ozvolt:vandaag:ingeklapt:${gebruiker || 'eigenaar'}:${kaart}`

export default function InklapKaart({ id, kaart, gebruiker, titel, rechts, className = '', children }: {
  id?: string
  /** Vaste naam van de kaart, bv. 'opvolgen' */
  kaart: string
  gebruiker: string
  titel: ReactNode
  /** Rechts in de kopregel, bv. een link "Alle" */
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
    <section id={id} aria-labelledby={kopId} className={`vd-kaart ${className}`.trim()} data-ingeklapt={ingeklapt ? '' : undefined}>
      <div className="vd-kaart-kopregel">
        <h2 id={kopId} className="vd-kaart-kop">
          <button type="button" className="vd-inklap" onClick={wissel} aria-expanded={!ingeklapt} aria-controls={inhoudId}>
            <span className="vd-inklap-pijl" aria-hidden="true"><Icon name="chevron-right" size={16} /></span>
            {titel}
          </button>
        </h2>
        {rechts}
      </div>
      <div id={inhoudId} hidden={ingeklapt}>{children}</div>
    </section>
  )
}
