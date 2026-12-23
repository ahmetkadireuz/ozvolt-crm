'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

/* Handmatig doorzetten vanaf het projectbord, via de bestaande routes:
   - status: PATCH /api/klussen/[id] { status }  (bv. schouwing gedaan → in_behandeling)
   - stap:   PATCH /api/klussen/[id]/dossier { stap, gedaan: true }  (bv. installatie → oplevering)
   Maakt geen facturen en verstuurt niets. */
export default function VolgendeStapKnop({ klusId, status, stap, label, uitleg, tekst = false }: {
  klusId: number; status?: string; stap?: string; label: string; uitleg: string; tekst?: boolean
}) {
  const router = useRouter()
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState<string | null>(null)

  async function klik() {
    setBezig(true); setFout(null)
    try {
      const url = stap ? `/api/klussen/${klusId}/dossier` : `/api/klussen/${klusId}`
      const body = stap ? { stap, gedaan: true } : { status }
      const r = await fetch(url, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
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
      <button type="button" className={tekst ? 'bord-tekstknop' : 'bord-knop'} onClick={klik} disabled={bezig}
        aria-busy={bezig || undefined} title={uitleg}>
        {bezig ? 'Bezig…' : label}
      </button>
      {fout && <span className="bord-fout" role="alert">{fout}</span>}
    </>
  )
}
