'use client'

import { useEffect } from 'react'
import Link from 'next/link'

// Vangt fouten op de klantpagina af: een nette melding in plaats van een wit
// "Application error"-scherm. Zijbalk en menu blijven gewoon werken.
export default function KlantFout({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error('[klantpagina]', error)
  }, [error])

  return (
    <div style={{ maxWidth: 520 }}>
      <div className="card" style={{ borderLeft: '3px solid var(--tint-red, #dc2626)' }}>
        <div className="section-label">Er ging iets mis</div>
        <p style={{ fontSize: '.86rem', color: 'var(--text-2)', lineHeight: 1.7, margin: '0 0 14px' }}>
          De klantgegevens konden niet worden getoond. Wat je hebt opgeslagen is meestal wel bewaard; probeer de pagina opnieuw te laden.
        </p>
        {error.digest && (
          <p style={{ fontSize: 11, color: 'var(--text-soft)', margin: '0 0 14px', fontFamily: 'monospace' }}>Foutcode: {error.digest}</p>
        )}
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => reset()}>Opnieuw proberen</button>
          <Link href="/klanten" className="btn btn-ghost btn-sm">Naar klanten</Link>
        </div>
      </div>
    </div>
  )
}
