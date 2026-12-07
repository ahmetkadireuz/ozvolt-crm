'use client'

import { useState } from 'react'
import FotoKiezer, { type FotoWaarde } from '@/components/FotoKiezer'

export default function OffertepaginaClient({ begin }: { begin: FotoWaarde | null }) {
  const [foto, setFoto] = useState<FotoWaarde | null>(begin)
  const [status, setStatus] = useState('')

  async function opslaan() {
    setStatus('Opslaan…')
    const res = await fetch('/api/instellingen/omslag', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ foto }),
    })
    const data = await res.json().catch(() => ({}))
    setStatus(res.ok ? 'Opgeslagen' : data.error ?? 'Opslaan mislukt')
  }

  return (
    <div className="zk" style={{ maxWidth: 640 }}>
      <h2 className="zk-kop">Standaard omslagfoto</h2>
      <div className="zk-uitleg" style={{ marginTop: 0, marginBottom: 12 }}>
        Komt op de omslag van elke thuisbatterij-offerte zonder eigen foto, met een donkere overlay erover.
        Gebruik een eigen foto, bijvoorbeeld van een opgeleverd project. Liggend formaat werkt het best.
        Zonder foto blijft de omslag donkerblauw.
      </div>
      <FotoKiezer waarde={foto} onChange={setFoto} endpoint="/api/fotos" extra={{ map: 'instellingen' }} label="Foto" maxZijde={2400} />
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <button type="button" className="btn btn-primary" onClick={opslaan}>Opslaan</button>
        {status && <span style={{ fontSize: '.84rem', color: 'var(--text-soft)' }}>{status}</span>}
      </div>
    </div>
  )
}
