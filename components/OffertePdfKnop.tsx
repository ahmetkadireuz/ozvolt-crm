'use client'

import Icon from '@/components/Icon'

/**
 * Download van de offertepagina zelf (zoals de klant hem ziet), via de printfunctie van de
 * browser: de pagina heeft een eigen A4-opmaak. De klant kiest "Opslaan als PDF".
 */
export default function OffertePdfKnop() {
  return (
    <div className="od-pdf-knop-wrap">
      <button type="button" className="kp-pdf-knop" onClick={() => window.print()}>
        <Icon name="download" size={16} />
        PDF downloaden
      </button>
      <p className="od-pdf-uitleg">Kies bij het afdrukken voor “Opslaan als PDF”.</p>
    </div>
  )
}
