'use client'

import { useEffect, useState } from 'react'

// Vaste balk onderin op telefoon: totaalbedrag + knop naar het tekenblok.
// Verdwijnt zodra het akkoordblok (#akkoord) in beeld is, zodat hij het tekenformulier niet afdekt.
// Zichtbaarheid per schermbreedte, na tekenen en bij printen regelt de CSS (.od-balk in OfferteDocument).
export default function OfferteTekenBalk({ totaal }: { totaal: string }) {
  const [verborgen, setVerborgen] = useState(false)

  useEffect(() => {
    const doel = document.getElementById('akkoord')
    if (!doel || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => setVerborgen(e.isIntersecting), { rootMargin: '0px 0px -80px 0px' })
    io.observe(doel)
    return () => io.disconnect()
  }, [])

  return (
    <div className="od-balk" data-verborgen={verborgen ? '1' : '0'} aria-hidden={verborgen}>
      <div>
        <div className="od-balk-k od-mono">Totaal incl. btw</div>
        <div className="od-balk-v">{totaal}</div>
      </div>
      <a href="#akkoord" className="od-pil od-pil-ink" tabIndex={verborgen ? -1 : 0}>Tekenen</a>
    </div>
  )
}
