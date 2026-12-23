import { STATUS_LABELS } from '@/components/StatusBadge'
import s from './ui.module.css'

type Toon = 'neutraal' | 'accent' | 'groen' | 'oranje' | 'rood'

/** Zelfde statussen als StatusBadge, met de kleuren uit de ontwerp-tokens. Altijd tekst + kleur. */
const TOON: Record<string, Toon> = {
  nieuw: 'accent',
  in_behandeling: 'oranje',
  offerte_gestuurd: 'accent',
  gepland: 'groen',
  afgerond: 'neutraal',
  concept: 'neutraal',
  gestuurd: 'accent',
  verstuurd: 'accent',
  geaccepteerd: 'groen',
  betaald: 'groen',
  verlopen: 'rood',
  geweigerd: 'rood',
  te_laat: 'rood',
  vervangen: 'neutraal',
}

const KLASSE: Record<Toon, string> = {
  neutraal: s.tNeutraal, accent: s.tAccent, groen: s.tGroen, oranje: s.tOranje, rood: s.tRood,
}

/**
 * StatusLabel — omhult StatusBadge: dezelfde statussen en teksten (STATUS_LABELS),
 * kleuren uit de tokens. Met `toon` + `children` ook voor losse labels ("uit schouwing", "product").
 */
export default function StatusLabel({ status, toon, klein = false, children, title }: {
  status?: string
  toon?: Toon
  klein?: boolean
  children?: React.ReactNode
  title?: string
}) {
  const t = toon ?? (status ? TOON[status] : undefined) ?? 'neutraal'
  const tekst = children ?? (status ? STATUS_LABELS[status] ?? status : '')
  const klassen = [s.status, KLASSE[t], klein ? s.klein : '', status === 'vervangen' ? s.doorgestreept : ''].filter(Boolean).join(' ')
  return <span className={klassen} title={title}>{tekst}</span>
}
