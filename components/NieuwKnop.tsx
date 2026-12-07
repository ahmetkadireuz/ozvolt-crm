'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import Icon from './Icon'

const OPTIES = [
  { href: '/klussen/nieuw', label: 'Project', icoon: 'briefcase' as const },
  { href: '/offertes/nieuw', label: 'Offerte', icoon: 'file-text' as const },
  { href: '/facturen/nieuw', label: 'Factuur', icoon: 'receipt' as const },
  { href: '/klanten/nieuw', label: 'Klant', icoon: 'users' as const },
  { href: '/agenda', label: 'Afspraak', icoon: 'calendar' as const },
]

/** "+ Nieuw" met een klein keuzemenu (project, offerte, factuur, klant, afspraak). */
export default function NieuwKnop() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function klik(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    function toets(e: KeyboardEvent) { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', klik)
    document.addEventListener('keydown', toets)
    return () => { document.removeEventListener('mousedown', klik); document.removeEventListener('keydown', toets) }
  }, [open])

  return (
    <div className="nieuw-knop" ref={ref}>
      <button type="button" className="vd-knop-nieuw" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <Icon name="plus" size={16} strokeWidth={2.2} /> Nieuw
      </button>
      {open && (
        <div className="nieuw-menu" role="menu">
          {OPTIES.map(o => (
            <Link key={o.label} href={o.href} role="menuitem" className="nieuw-menu-item" onClick={() => setOpen(false)}>
              <Icon name={o.icoon} size={17} /> {o.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
