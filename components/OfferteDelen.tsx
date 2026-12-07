import type { ReactNode } from 'react'

const INK = '#1C2A44'
const ACCENT = '#3E8EDE'

// Bouwstenen van de offertepagina, gedeeld door OfferteDocument en OfferteBatterij.

export function Hoofdstuk({ nr, boven, titel, accent, intro, id, className, children }: {
  nr: number
  boven: string
  /** Tweekleurige kop: eerste deel navy, `accent` in blauw */
  titel: string
  accent: string
  intro?: ReactNode
  id?: string
  className?: string
  children: ReactNode
}) {
  return (
    <section id={id} className={`od-hfd${className ? ` ${className}` : ''}`}>
      <div className="od-wrap">
        <div className="od-mono od-eyebrow">{String(nr).padStart(2, '0')} · {boven}</div>
        <h2 className="od-hfd-titel">{titel} <span>{accent}</span></h2>
        {intro && <p className="od-hfd-intro">{intro}</p>}
        <div className="od-hfd-inhoud">{children}</div>
      </div>
    </section>
  )
}

export function Punt({ children }: { children: ReactNode }) {
  return (
    <li>
      <span className="od-vink" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
      </span>
      <span>{children}</span>
    </li>
  )
}

export const BATTERIJ_STAPPEN = [
  {
    label: 'Overdag', titel: 'Zonnestroom opslaan', balk: { ml: '22%', bg: INK },
    tekst: 'Wat u niet direct verbruikt, gaat de batterij in in plaats van het net op.',
    icoon: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  },
  {
    label: 'Opslaan', titel: 'De batterij laadt op', balk: { ml: '0', bg: '#5B7A99' },
    tekst: 'Met een dynamisch energiecontract kan de batterij ook laden op andere momenten.',
    icoon: <><rect x="6" y="4" width="12" height="17" rx="2" /><path d="M10 2h4M9 15h6M9 11h6" /></>,
  },
  {
    label: '’s Avonds', titel: 'Eigen stroom gebruiken', balk: { ml: '44%', bg: ACCENT },
    tekst: 'Koken, wassen of de auto laden op stroom die u zelf heeft opgewekt.',
    icoon: <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />,
  },
]


/** De drie stappen van een thuisbatterij met de balken uit het logo. */
export function BatterijStappen() {
  return (
    <ol className="od-stappen">
      {BATTERIJ_STAPPEN.map(st => (
        <li key={st.label}>
          <div className="od-stap-kop">
            <span className="od-stap-icoon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{st.icoon}</svg>
            </span>
            <span className="od-stap-balk" style={{ marginLeft: st.balk.ml, background: st.balk.bg }} aria-hidden="true" />
          </div>
          <div className="od-mono od-stap-label">{st.label}</div>
          <h3 className="od-stap-titel">{st.titel}</h3>
          <p className="od-stap-tekst">{st.tekst}</p>
        </li>
      ))}
    </ol>
  )
}

// Wat bij het plaatsen van een thuisbatterij hoort (zelfde punten als de dienstpagina op de website)
export const BATTERIJ_INBEGREPEN = [
  'Keuze van een veilige plek',
  'Eigen groep met de juiste beveiliging',
  'Plaatsing, aansluiting en in bedrijf stellen',
  'Koppelen aan de app of het energiesysteem',
  'Meetrapport volgens NEN 1010',
]
