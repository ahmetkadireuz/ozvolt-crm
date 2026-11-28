'use client'

import { useState, useRef } from 'react'
import type { OfferteBetaling, OfferteTermijn } from '@/lib/offerte-betalen'

const fmtEuro = (n: number) => new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' }).format(n)

const NAVY = '#1b2d4a'
const GREEN = '#1a7a3c'
const RAND = '#e6dfd1'
const labelStijl = { fontSize: 12, fontWeight: 700, color: '#4b5563', textTransform: 'uppercase', letterSpacing: '.08em', display: 'block', marginBottom: 6 } as const
const veldStijl = { width: '100%', padding: '13px 14px', border: '1.5px solid #d9d1c0', borderRadius: 10, fontSize: 16, fontFamily: 'inherit', outline: 'none', background: '#fff', color: '#0f172a' } as const

function TermijnKnop({ t, titel, kleur }: { t: OfferteTermijn; titel: string; kleur: string }) {
  if (t.status === 'betaald') {
    return (
      <div style={{ flex: 1, minWidth: 160, background: '#e9f7ee', border: '1px solid #bfe3cb', color: '#14602f', borderRadius: 12, padding: '12px 16px', textAlign: 'center', fontWeight: 600, fontSize: 13 }}>
        {titel}<br /><strong>Betaald</strong>
      </div>
    )
  }
  if (t.status === 'link' && t.url) {
    return (
      <a href={t.url} style={{ flex: 1, minWidth: 160, display: 'block', background: kleur, color: '#fff', borderRadius: 12, padding: '12px 16px', textDecoration: 'none', textAlign: 'center', fontWeight: 600, fontSize: 13 }}>
        {titel} betalen<br /><strong style={{ fontSize: 16 }}>{fmtEuro(t.bedrag)}</strong>
      </a>
    )
  }
  return (
    <div style={{ flex: 1, minWidth: 160, fontSize: 13, color: '#4b5563', alignSelf: 'center', lineHeight: 1.5, textAlign: 'left' }}>
      {titel}: {t.status === 'na_oplevering' ? 'u ontvangt de eindfactuur na oplevering.' : 'u ontvangt de factuur binnenkort.'}
    </div>
  )
}

export function BetaalLinks({ betaling }: { betaling: OfferteBetaling | null }) {
  if (!betaling || betaling.termijnen.length === 0) return null
  const kop = { fontSize: 12, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: '#4b5563', marginBottom: 10 } as const
  const blok = { marginTop: 20, paddingTop: 18, borderTop: `1px solid ${RAND}` } as const
  if (betaling.is50_50) {
    return (
      <div className="od-pay" style={blok}>
        <div style={kop}>Betaling in twee termijnen</div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <TermijnKnop t={betaling.termijnen[0]} titel="Eerste termijn" kleur={GREEN} />
          {betaling.termijnen[1] && <TermijnKnop t={betaling.termijnen[1]} titel="Tweede termijn" kleur={NAVY} />}
        </div>
      </div>
    )
  }
  const t = betaling.termijnen[0]
  if (t.status === 'betaald') {
    return <div className="od-pay" style={{ ...blok, fontSize: 15, fontWeight: 700, color: '#14602f' }}>Betaald</div>
  }
  if (t.status !== 'link' || !t.url) {
    return <div className="od-pay" style={{ ...blok, fontSize: 14, color: '#4b5563' }}>U ontvangt de factuur binnenkort.</div>
  }
  return (
    <div className="od-pay" style={blok}>
      <div style={kop}>Online betalen</div>
      <a href={t.url} style={{ display: 'inline-block', background: GREEN, color: '#fff', borderRadius: 12, padding: '14px 28px', textDecoration: 'none', fontWeight: 700, fontSize: 16 }}>
        Nu betalen: {fmtEuro(t.bedrag)}
      </a>
    </div>
  )
}

interface Props {
  token: string
  isGeaccepteerd: boolean
  acceptedName: string | null
  acceptedAt: string | null
  klantEmail: string
  totaal: string
  btwPct: number
  /** Server-side bepaald (Tikkie van de factuur); alleen meegeven aan wie de offerte mag zien */
  betaling?: OfferteBetaling | null
}

export default function SignForm({ token, isGeaccepteerd, acceptedName, acceptedAt, klantEmail, totaal, btwPct, betaling }: Props) {
  const [naam, setNaam] = useState('')
  const [email, setEmail] = useState(klantEmail)
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(isGeaccepteerd)
  const [dynamischeBetaling, setDynamischeBetaling] = useState<OfferteBetaling | null>(null)
  const [error, setError] = useState('')
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [isDrawing, setIsDrawing] = useState(false)
  const [hasSigned, setHasSigned] = useState(false)

  function startDraw(e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d')!
    ctx.strokeStyle = '#1d2f4c'
    ctx.lineWidth = 2.5
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    setIsDrawing(true)
    const pos = getPos(e, canvas)
    ctx.beginPath()
    ctx.moveTo(pos.x, pos.y)
  }

  function draw(e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) {
    if (!isDrawing) return
    e.preventDefault()
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d')!
    const pos = getPos(e, canvas)
    ctx.lineTo(pos.x, pos.y)
    ctx.stroke()
    setHasSigned(true)
  }

  function stopDraw() { setIsDrawing(false) }

  function clearSign() {
    const canvas = canvasRef.current!
    canvas.getContext('2d')!.clearRect(0, 0, canvas.width, canvas.height)
    setHasSigned(false)
  }

  function getPos(e: any, canvas: HTMLCanvasElement) {
    const rect = canvas.getBoundingClientRect()
    const scaleX = canvas.width / rect.width
    const scaleY = canvas.height / rect.height
    if (e.touches) {
      return { x: (e.touches[0].clientX - rect.left) * scaleX, y: (e.touches[0].clientY - rect.top) * scaleY }
    }
    return { x: (e.clientX - rect.left) * scaleX, y: (e.clientY - rect.top) * scaleY }
  }

  async function submit() {
    if (!naam.trim()) { setError('Vul uw naam in'); return }
    if (!hasSigned) { setError('Plaats uw handtekening in het vak'); return }
    setError('')
    setLoading(true)
    try {
      const res = await fetch('/api/offertes/accepteren', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, naam: naam.trim(), email: email.trim() || undefined }),
      })
      const data = await res.json()
      if (data.ok) {
        if (data.betaling) setDynamischeBetaling(data.betaling)
        setDone(true)
      }
      else setError(data.error ?? 'Er ging iets mis')
    } catch {
      setError('Verbinding mislukt, probeer opnieuw')
    } finally {
      setLoading(false)
    }
  }

  if (done) {
    return (
      <div className="od-getekend" style={{ background: '#fff', border: `1px solid ${RAND}`, borderLeft: `4px solid ${GREEN}`, borderRadius: 14, padding: '22px 22px' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
          <span aria-hidden="true" style={{ flexShrink: 0, width: 40, height: 40, borderRadius: '50%', background: '#e9f7ee', color: GREEN, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
          </span>
          <div style={{ minWidth: 0 }}>
            <div className="od-serif" style={{ fontSize: 22, fontWeight: 500, color: NAVY, lineHeight: 1.2, marginBottom: 4 }}>Offerte getekend</div>
            <div style={{ fontSize: 15, color: '#374151' }}>
              Ondertekend door <strong>{acceptedName || naam}</strong>{acceptedAt ? ` op ${acceptedAt}` : ''}
            </div>
            <div style={{ fontSize: 14, color: '#4b5563', marginTop: 8, lineHeight: 1.6 }}>
              Ozvolt neemt spoedig contact met u op om de werkzaamheden in te plannen.
              Vragen? Mail naar <a href="mailto:financien@ozvoltelektro.nl" style={{ color: NAVY, fontWeight: 600 }}>financien@ozvoltelektro.nl</a>.
            </div>
          </div>
        </div>
        <BetaalLinks betaling={dynamischeBetaling ?? betaling ?? null} />
      </div>
    )
  }

  return (
    <div className="od-sign-form" style={{ border: `1px solid ${RAND}`, background: '#fff', borderRadius: 14, padding: '22px 20px' }}>
      <p style={{ fontSize: 14, color: '#4b5563', lineHeight: 1.7, marginBottom: 20 }}>
        Door te ondertekenen gaat u akkoord met de uitvoering van bovenstaande werkzaamheden door
        Ozvolt Elektrotechniek tegen de vermelde bedragen (incl. {btwPct}% btw).
        Op al onze werkzaamheden zijn onze algemene voorwaarden van toepassing.
      </p>

      <div className="od-sign-grid">
        <div>
          <label htmlFor="od-sign-naam" style={labelStijl}>Uw naam *</label>
          <input
            id="od-sign-naam"
            value={naam}
            onChange={e => setNaam(e.target.value)}
            placeholder="Voor- en achternaam"
            autoComplete="name"
            style={veldStijl}
          />
        </div>
        <div>
          <label htmlFor="od-sign-email" style={labelStijl}>E-mailadres</label>
          <input
            id="od-sign-email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="uw@email.nl"
            type="email"
            inputMode="email"
            autoComplete="email"
            style={veldStijl}
          />
        </div>
      </div>

      <div style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <label style={{ ...labelStijl, marginBottom: 0 }}>Handtekening *</label>
          <button onClick={clearSign} type="button" style={{ fontSize: 13, color: '#4b5563', background: 'none', border: 'none', cursor: 'pointer', padding: '6px 8px', fontFamily: 'inherit', textDecoration: 'underline' }}>Wissen</button>
        </div>
        <canvas
          aria-label="Handtekeningvak"
          ref={canvasRef}
          width={620}
          height={130}
          onMouseDown={startDraw}
          onMouseMove={draw}
          onMouseUp={stopDraw}
          onMouseLeave={stopDraw}
          onTouchStart={startDraw}
          onTouchMove={draw}
          onTouchEnd={stopDraw}
          style={{ width: '100%', height: 130, border: '1.5px dashed #c9bfa9', borderRadius: 10, cursor: 'crosshair', background: '#fdfcf9', touchAction: 'none', display: 'block' }}
        />
        <div style={{ fontSize: 13, color: '#6b7280', marginTop: 6 }}>Teken hierboven met uw vinger of muis</div>
      </div>

      {error && <div role="alert" style={{ background: '#fef2f2', border: '1px solid #fca5a5', borderRadius: 10, padding: '10px 14px', color: '#b91c1c', fontSize: 14, marginBottom: 16 }}>{error}</div>}

      <button
        onClick={submit}
        disabled={loading}
        type="button"
        style={{ width: '100%', background: GREEN, color: '#fff', border: 'none', borderRadius: 12, padding: '16px 24px', fontSize: 16, fontWeight: 700, boxShadow: '0 4px 14px rgba(26,122,60,.28)', cursor: loading ? 'not-allowed' : 'pointer', opacity: loading ? .7 : 1, fontFamily: 'inherit' }}
      >
        {loading ? 'Bezig met verwerken...' : `Akkoord en ondertekenen: ${totaal}`}
      </button>
    </div>
  )
}
