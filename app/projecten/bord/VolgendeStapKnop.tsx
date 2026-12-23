'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

/* "Volgende stap" op het projectbord: hoogt alleen de projectstatus op via de bestaande
   statusroute (PATCH /api/klussen/[id]). Maakt geen facturen en verstuurt niets. */
export default function VolgendeStapKnop({ klusId, status, label }: { klusId: number; status: string; label: string }) {
  const router = useRouter()
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState<string | null>(null)

  async function klik() {
    setBezig(true); setFout(null)
    try {
      const r = await fetch(`/api/klussen/${klusId}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }),
      })
      if (!r.ok) throw new Error((await r.json().catch(() => ({})))?.error ?? 'Mislukt')
      router.refresh()
    } catch (e) {
      setFout(e instanceof Error ? e.message : 'Mislukt')
    } finally {
      setBezig(false)
    }
  }

  return (
    <>
      <button type="button" className="vd-actie-knop bord-knop" onClick={klik} disabled={bezig} aria-busy={bezig || undefined}
        title="Schouwing gedaan: zet het project op In behandeling">
        {bezig ? 'Bezig…' : label}
      </button>
      {fout && <span className="bord-fout" role="alert">{fout}</span>}
    </>
  )
}
