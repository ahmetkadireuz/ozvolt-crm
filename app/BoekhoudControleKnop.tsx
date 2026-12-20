'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

/** Knop op de kaart "Boekhouding sluit niet aan": controle CRM ↔ Moneybird nu opnieuw uitvoeren. */
export default function BoekhoudControleKnop() {
  const router = useRouter()
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState<string | null>(null)

  async function controleer() {
    setBezig(true)
    setFout(null)
    const res = await fetch('/api/moneybird/controle', { method: 'POST' })
    const data = await res.json().catch(() => ({}))
    setBezig(false)
    if (!res.ok) setFout(data?.error ?? 'Controle mislukt')
    router.refresh()
  }

  return (
    <>
      <button type="button" className="vd-meer" onClick={controleer} disabled={bezig}
        style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, font: 'inherit', fontWeight: 600 }}>
        {bezig ? 'Bezig…' : 'Opnieuw controleren'}
      </button>
      {fout && <span style={{ fontSize: '.74rem', color: 'var(--red)' }}>{fout}</span>}
    </>
  )
}
