export const dynamic = 'force-dynamic'
export const revalidate = 0

import type { Metadata } from 'next'
import Link from 'next/link'
import { projectbordData, type BordKaart } from '@/lib/projectbord'
import { STAPPEN } from '@/lib/project-dossier'
import { LOOPT_VAST_DAGEN } from '@/lib/projectbord-stappen'
import { getSession } from '@/lib/session'
import { isEigenaar, rolUitSessie } from '@/lib/producten-shared'
import { datumSleutel, formatTijd, vandaagSleutel } from '@/lib/tijd'
import VolgendeStapKnop from './VolgendeStapKnop'

export const metadata: Metadata = { title: 'Projectbord' }

const euro = (n: number) => new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n)

/** "vandaag 15:00", "morgen 09:00", "di 29 dec 08:30" */
function afspraakTekst(iso: string): string {
  const dag = datumSleutel(iso)
  const vandaag = vandaagSleutel()
  const tijd = formatTijd(iso)
  if (dag === vandaag) return `vandaag ${tijd}`
  const morgen = new Date(Date.parse(`${vandaag}T12:00:00Z`) + 86400000).toISOString().slice(0, 10)
  if (dag === morgen) return `morgen ${tijd}`
  const d = new Date(iso).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Amsterdam' })
  return `${d} ${tijd}`
}

function tijdTekst(k: BordKaart): string | null {
  if (k.afspraak) return afspraakTekst(k.afspraak)
  if (k.dagen === null) return null
  if (k.dagen === 0) return 'sinds vandaag in deze fase'
  return `${k.dagen === 1 ? '1 dag' : `${k.dagen} dagen`} in deze fase`
}

function Kaart({ k, toonBedrag }: { k: BordKaart; toonBedrag: boolean }) {
  const tijd = tijdTekst(k)
  return (
    <li>
      <article className={`bord-kaart${k.looptVast ? ' bord-vast' : ''}`}>
        {k.looptVast && <span className="bord-vast-label">loopt vast · {k.dagen} dagen</span>}
        <Link href={`/klussen/${k.id}`} className="bord-kaart-link">
          <span className="bord-werk">{k.werk || 'Project'}</span>
          <span className="bord-sub">{[k.klantNaam, k.plaats].filter(Boolean).join(' · ')}</span>
        </Link>
        {toonBedrag && k.bedrag !== null && <span className="bord-bedrag vd-bedrag">{euro(k.bedrag)}</span>}
        {tijd && <span className="bord-sub">{tijd}</span>}
        {k.acties.length > 0 && (
          <div className="bord-actie">
            {k.acties.map(a => a.soort === 'link'
              ? <Link key={a.label} href={a.href} className={`bord-knop${a.primair ? ' bord-knop-primair' : ''}`}>{a.label}</Link>
              : <VolgendeStapKnop key={a.label} klusId={k.id} label={a.label} uitleg={a.uitleg}
                  status={a.soort === 'status' ? a.status : undefined} stap={a.soort === 'stap' ? a.stap : undefined}
                  tekst={k.acties.length > 1} />)}
          </div>
        )}
      </article>
    </li>
  )
}

export default async function ProjectbordPagina(props: { searchParams: Promise<{ stap?: string; filter?: string }> }) {
  const { stap, filter } = await props.searchParams
  const [{ kaarten: alle, perStap }, session] = await Promise.all([projectbordData(), getSession()])
  const toonBedrag = isEigenaar(rolUitSessie(session ?? {}))
  const alleenVast = filter === 'vast'
  const kaarten = alleenVast ? alle.filter(k => k.looptVast) : alle
  const aantalVast = alle.filter(k => k.looptVast).length
  const telling = STAPPEN.map((_, i) => kaarten.filter(k => k.stap === i).length)
  const gekozen = STAPPEN.findIndex(s => s.sleutel === stap)
  // Mobiel: één fase tegelijk. Zonder keuze de eerste fase met projecten.
  const mobielStap = gekozen >= 0 ? gekozen : Math.max(0, telling.findIndex(n => n > 0))
  const link = (p: { stap?: string | null; vast?: boolean }) => {
    const q = new URLSearchParams()
    if (p.stap) q.set('stap', p.stap)
    if (p.vast) q.set('filter', 'vast')
    const s = q.toString()
    return `/projecten/bord${s ? `?${s}` : ''}`
  }
  const huidigeStap = gekozen >= 0 ? STAPPEN[gekozen].sleutel : null

  return (
    <div className="bord">
      <header className="bord-kop">
        <div>
          <Link href="/" className="vd-meer">← Vandaag</Link>
          <h1 className="page-title" style={{ margin: '4px 0 0' }}>Projectbord</h1>
          <p className="page-sub">
            {alle.length === 0 ? 'Geen lopende projecten.' : `${alle.length} lopende ${alle.length === 1 ? 'project' : 'projecten'}`}
            {' · '}fase volgt vanzelf uit wat er gebeurt; met de knop zet je hem handmatig door
          </p>
        </div>
        <nav aria-label="Filter" className="bord-filters">
          <Link href={link({ stap: huidigeStap })} aria-current={!alleenVast ? 'page' : undefined} className={`bord-filter${!alleenVast ? ' actief' : ''}`}>Alle</Link>
          <Link href={link({ stap: huidigeStap, vast: true })} aria-current={alleenVast ? 'page' : undefined} className={`bord-filter${alleenVast ? ' actief' : ''}`}>
            Loopt vast ({aantalVast})
          </Link>
        </nav>
      </header>

      {/* Mobiel: stapkeuze (wrapt, geen horizontaal scrollen) + lijst van die fase */}
      <nav aria-label="Fase kiezen" className="bord-stapkeuze">
        {perStap.map((s, i) => (
          <Link key={s.sleutel} href={link({ stap: s.sleutel, vast: alleenVast })} aria-current={i === mobielStap ? 'page' : undefined}
            className={`bord-stap-tab${i === mobielStap ? ' actief' : ''}${telling[i] === 0 ? ' leeg' : ''}`}>
            {s.label} <span className="bord-teller">{telling[i]}</span>
          </Link>
        ))}
      </nav>
      <section className="bord-mobiel" aria-label={`Fase ${STAPPEN[mobielStap].label}`}>
        {telling[mobielStap] === 0
          ? <p className="vd-leeg">Geen projecten in deze fase.</p>
          : <ul className="bord-lijst">{kaarten.filter(k => k.stap === mobielStap).map(k => <Kaart key={k.id} k={k} toonBedrag={toonBedrag} />)}</ul>}
      </section>

      {/* Laptop: 8 kolommen; een gekozen fase (vanaf Vandaag) krijgt een rand */}
      <div className="bord-kolommen">
        {STAPPEN.map((s, i) => {
          const inStap = kaarten.filter(k => k.stap === i)
          return (
            <section key={s.sleutel} className={`bord-kolom${i === gekozen ? ' gekozen' : ''}`} aria-label={`Fase ${s.label}`}>
              <h2 className="bord-kolom-kop">
                <span>{s.sleutel === 'akkoord' ? 'Akkoord' : s.label}</span>
                <span className="bord-tel">{inStap.length}</span>
              </h2>
              {inStap.length > 0 && <ul className="bord-lijst">{inStap.map(k => <Kaart key={k.id} k={k} toonBedrag={toonBedrag} />)}</ul>}
            </section>
          )
        })}
      </div>
      <p className="bord-voet">
        Afgeronde projecten staan hier niet, behalve nazorg in de laatste 30 dagen. “Loopt vast” = langer dan {LOOPT_VAST_DAGEN} dagen in dezelfde fase.
        Alleen “Volgende stap” en “Naar oplevering →” zetten een project handmatig door; de andere knoppen openen de plek waar je het zelf doet.
      </p>
    </div>
  )
}
