'use client'

import Link from 'next/link'
import Logo from '@/components/Logo'
import { usePathname } from 'next/navigation'
import Icon, { IconName } from './Icon'
import ThemaKnop from './ThemaKnop'
import type { Rol } from '@/lib/rollen'
import {
  MenuIcoon as MenuIcoonNaam, MenuItem, menuVoorRol, isActief,
  MENU_EXTRA, MELDINGEN, MOBIELE_TABS,
} from './menu-config'

/** Iconen die (nog) niet in Icon.tsx staan, hier lokaal om botsingen met andere bouw te voorkomen. */
const EXTRA_PADEN: Record<string, React.ReactNode> = {
  today: (<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>),
  tag: (<><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z" /><circle cx="7.5" cy="7.5" r="1.3" /></>),
  folder: (<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />),
  chart: (<><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>),
  settings: (<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></>),
}

export function MenuIcoon({ naam, size = 18 }: { naam: MenuIcoonNaam; size?: number }) {
  const extra = EXTRA_PADEN[naam]
  if (!extra) return <Icon name={naam as IconName} size={size} />
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {extra}
    </svg>
  )
}

export default function Sidebar({ nieuwCount = 0, notifCount = 0, rol = 'eigenaar' }: { nieuwCount?: number; notifCount?: number; rol?: Rol }) {
  const pathname = usePathname()

  if (pathname.startsWith('/login') || pathname.startsWith('/api')) return null

  const groepen = menuVoorRol(rol)
  const alleItems = groepen.flatMap(g => g.items)
  const extra = MENU_EXTRA.filter(i => i.rollen.includes(rol))
  const toonMeldingen = MELDINGEN.rollen.includes(rol)

  function closeSidebar() {
    document.getElementById('sidebar')?.classList.remove('open')
    document.getElementById('sidebar-backdrop')?.classList.remove('open')
  }

  function teller(item: MenuItem) {
    if (item.teller === 'nieuw' && nieuwCount > 0) return nieuwCount
    return 0
  }

  function renderItem(item: MenuItem) {
    const n = teller(item)
    const actief = isActief(item, pathname)
    return (
      <Link key={item.href} href={item.href} className={`nav-item${item.sub ? ' nav-sub' : ''} ${actief ? 'active' : ''}`}
        aria-current={actief ? 'page' : undefined} onClick={closeSidebar}>
        <span className="nav-ico"><MenuIcoon naam={item.icoon} /></span>
        <span>{item.label}</span>
        {n > 0 && <span className="n-badge" aria-label={`${n} nieuw`}>{n}</span>}
      </Link>
    )
  }

  const mobileTabs = MOBIELE_TABS
    .map(href => alleItems.find(i => i.href === href))
    .filter((i): i is MenuItem => !!i)

  return (
    <>
      <aside className="sidebar" id="sidebar" aria-label="Hoofdmenu">
        <div className="sb-brand">
          <Logo size={34} variant="neg" />
          {toonMeldingen && (
            <Link
              href={MELDINGEN.href}
              className={`sb-bel ${isActief(MELDINGEN, pathname) ? 'active' : ''}`}
              aria-label={notifCount > 0 ? `Meldingen (${notifCount} ongelezen)` : 'Meldingen'}
              title="Meldingen"
              onClick={closeSidebar}
            >
              <Icon name="bell" size={19} />
              {notifCount > 0 && <span className="sb-bel-teller">{notifCount > 99 ? '99+' : notifCount}</span>}
            </Link>
          )}
        </div>

        <nav className="sb-nav">
          {groepen.map((g, gi) => (
            <div key={g.titel ?? `groep-${gi}`} className="sb-groep">
              {g.titel && <div className="sb-divider">{g.titel}</div>}
              {g.items.map(renderItem)}
            </div>
          ))}
        </nav>

        <div className="sb-foot">
          {extra.length > 0 && (
            <div className="sb-snel">
              {extra.map(i => (
                <Link key={i.href} href={i.href} onClick={closeSidebar}
                  className={`sb-snel-knop ${isActief(i, pathname) ? 'active' : ''}`}
                  title={i.label} aria-label={i.label}>
                  <MenuIcoon naam={i.icoon} size={17} />
                  <span>{i.label}</span>
                </Link>
              ))}
            </div>
          )}
          <ThemaKnop />
          {rol !== 'eigenaar' && (
            <Link href="/wachtwoord" onClick={closeSidebar} className="logout-link" data-altijd-zichtbaar>
              <span className="nav-ico"><Icon name="lock" size={18} /></span>
              Wachtwoord wijzigen
            </Link>
          )}
          <button
            type="button"
            data-altijd-zichtbaar
            className="logout-link"
            style={{ width: '100%', cursor: 'pointer', background: 'none', border: 'none' }}
            onClick={() => fetch('/api/auth/logout', { method: 'POST' }).then(() => { window.location.href = '/login' })}
          >
            <span className="nav-ico"><Icon name="logout" size={18} /></span>
            Uitloggen
          </button>
        </div>
      </aside>

      <div
        className="sidebar-backdrop"
        id="sidebar-backdrop"
        onClick={closeSidebar}
      />

      <nav className="mobile-tab-bar" aria-label="Snelmenu">
        {mobileTabs.map(t => (
          <Link key={t.href} href={t.href} className={`mobile-tab ${isActief(t, pathname) ? 'active' : ''}`} onClick={closeSidebar}>
            <span className="nav-ico"><MenuIcoon naam={t.icoon} size={22} /></span>
            <span>{t.kort ?? t.label}</span>
          </Link>
        ))}
        {toonMeldingen && (
          <Link href={MELDINGEN.href} className={`mobile-tab ${isActief(MELDINGEN, pathname) ? 'active' : ''}`} onClick={closeSidebar}
            aria-label={notifCount > 0 ? `Meldingen (${notifCount} ongelezen)` : 'Meldingen'}>
            <span className="nav-ico mobile-tab-bel">
              <Icon name="bell" size={22} />
              {notifCount > 0 && <span className="sb-bel-teller">{notifCount > 99 ? '99+' : notifCount}</span>}
            </span>
            <span>Meldingen</span>
          </Link>
        )}
        <button
          type="button"
          className="mobile-tab"
          onClick={() => {
            document.getElementById('sidebar')?.classList.toggle('open')
            document.getElementById('sidebar-backdrop')?.classList.toggle('open')
          }}
        >
          <span className="nav-ico"><Icon name="menu" size={22} /></span>
          <span>Meer</span>
        </button>
      </nav>
    </>
  )
}
