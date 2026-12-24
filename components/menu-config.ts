import type { IconName } from './Icon'
import type { Rol } from '@/lib/rollen'

/**
 * Eén bron voor het hoofdmenu (zijbalk én mobiele tabbalk).
 * Per item staat welke rollen het zien. Nu alleen 'eigenaar'; een monteur
 * ziet straks alleen Vandaag, Projecten en Agenda.
 */
export type MenuIcoon = IconName | 'tag' | 'settings' | 'chart' | 'today' | 'folder'

export type MenuItem = {
  href: string
  label: string
  icoon: MenuIcoon
  rollen: Rol[]
  /** Extra paden waarop dit item als actief geldt (subpagina's/tabs). */
  actiefOp?: string[]
  /** Tellerbron uit de layout. */
  teller?: 'nieuw'
  /** Kort label voor de mobiele tabbalk. */
  kort?: string
  /** Subitem (ingesprongen onder het item erboven), bv. Projectbord onder Projecten. */
  sub?: boolean
}

export type MenuGroep = { titel?: string; items: MenuItem[] }

const IEDEREEN: Rol[] = ['eigenaar', 'meekijk', 'monteur']
const EIGENAAR: Rol[] = ['eigenaar']
/** Eigenaar en meekijk (boekhouder, alleen lezen) */
const LEZEN: Rol[] = ['eigenaar', 'meekijk']

export const MENU: MenuGroep[] = [
  {
    items: [
      { href: '/', label: 'Vandaag', icoon: 'today', rollen: IEDEREEN },
    ],
  },
  {
    titel: 'Werk',
    items: [
      { href: '/klussen', label: 'Projecten', icoon: 'briefcase', rollen: IEDEREEN, actiefOp: ['/projecten'], teller: 'nieuw' },
      { href: '/projecten/bord', label: 'Projectbord', icoon: 'dashboard', rollen: IEDEREEN, sub: true },
      { href: '/agenda', label: 'Agenda', icoon: 'calendar', rollen: IEDEREEN, actiefOp: ['/afspraken'] },
      { href: '/klanten', label: 'Klanten', icoon: 'users', rollen: LEZEN },
    ],
  },
  {
    titel: 'Geld',
    items: [
      { href: '/offertes', label: 'Offertes', icoon: 'file-text', rollen: LEZEN },
      { href: '/facturen', label: 'Facturen', icoon: 'receipt', rollen: LEZEN },
      { href: '/inkoop', label: 'Inkoop & kosten', kort: 'Inkoop', icoon: 'cart', rollen: LEZEN, actiefOp: ['/kosten', '/bonnen'] },
    ],
  },
  {
    titel: 'Kantoor',
    items: [
      { href: '/producten', label: 'Producten & prijzen', kort: 'Producten', icoon: 'tag', rollen: LEZEN },
      { href: '/groepenverklaring', label: 'Documenten & keuringen', kort: 'Documenten', icoon: 'folder', rollen: LEZEN },
      { href: '/cijfers', label: 'Boekhouding & cijfers', kort: 'Cijfers', icoon: 'chart', rollen: LEZEN, actiefOp: ['/instellingen/boekhouding', '/fiscaal'] },
      { href: '/instellingen', label: 'Instellingen', icoon: 'settings', rollen: EIGENAAR },
    ],
  },
]

/** Kleine iconen onderaan het menu (bestaande pagina's, geen losse menu-items meer). */
export const MENU_EXTRA: MenuItem[] = [
  { href: '/whatsapp', label: 'WhatsApp', icoon: 'whatsapp', rollen: EIGENAAR },
  { href: '/mail', label: 'Mail AI', icoon: 'sparkles', rollen: EIGENAAR },
]

export const MELDINGEN: MenuItem = { href: '/notificaties', label: 'Meldingen', icoon: 'bell', rollen: EIGENAAR }

/** Tabbalk op de telefoon (de rest zit achter "Meer"). */
export const MOBIELE_TABS = ['/', '/klussen', '/agenda', '/offertes']

export function menuVoorRol(rol: Rol): MenuGroep[] {
  return MENU
    .map(g => ({ ...g, items: g.items.filter(i => i.rollen.includes(rol)) }))
    .filter(g => g.items.length > 0)
}

export function isActief(item: MenuItem, pathname: string): boolean {
  const paden = [item.href, ...(item.actiefOp ?? [])]
  return paden.some(p => {
    if (p === '/') return pathname === '/'
    if (pathname === p || pathname.startsWith(p + '/')) {
      // "/instellingen" niet actief op "/instellingen/boekhouding" (dat hoort bij Cijfers)
      if (item.href === '/instellingen' && pathname.startsWith('/instellingen/boekhouding')) return false
      // "Projecten" niet actief op het projectbord (dat heeft een eigen subitem)
      if (item.href === '/klussen' && pathname.startsWith('/projecten/bord')) return false
      return true
    }
    return false
  })
}
