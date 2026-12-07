'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

export type SubTab = { href: string; label: string }

export const INKOOP_TABS: SubTab[] = [
  { href: '/inkoop', label: 'Inkoop' },
  { href: '/kosten', label: 'Kosten' },
  { href: '/bonnen', label: 'Bonnen' },
]

export const CIJFERS_TABS: SubTab[] = [
  { href: '/cijfers', label: 'Cijfers' },
  { href: '/instellingen/boekhouding', label: 'Boekhouding' },
  { href: '/fiscaal', label: 'Fiscaal' },
]

/** Tabs bovenaan pagina's die onder één menu-ingang vallen. */
export default function SubTabs({ tabs, label }: { tabs: SubTab[]; label: string }) {
  const pathname = usePathname()
  return (
    <nav className="sub-tabs" aria-label={label}>
      {tabs.map(t => {
        const actief = pathname === t.href || pathname.startsWith(t.href + '/')
        return (
          <Link key={t.href} href={t.href} className={`sub-tab ${actief ? 'active' : ''}`} aria-current={actief ? 'page' : undefined}>
            {t.label}
          </Link>
        )
      })}
    </nav>
  )
}
