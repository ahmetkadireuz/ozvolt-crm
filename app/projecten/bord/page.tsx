export const dynamic = 'force-dynamic'
export const revalidate = 0

import type { Metadata } from 'next'
import Link from 'next/link'
import { projectbordData, type BordKaart } from '@/lib/projectbord'
import { STAPPEN } from '@/lib/project-dossier'
import { LOOPT_VAST_DAGEN } from '@/lib/projectbord-stappen'
import { getSession } from '@/lib/session'
import { isEigenaar, rolUitSessie } from '@/lib/producten-shared'
import Icon from '@/components/Icon'
import VolgendeStapKnop from './VolgendeStapKnop'

export const metadata: Metadata = { title: 'Projectbord' }

const euro = (n: number) => new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n)
const dagenTekst = (n: number) => (n === 0 ? 'sinds vandaag' : n === 1 ? '1 dag' : `${n} dagen`)

function Kaart({ k, toonBedrag }: { k: BordKaart; toonBedrag: boolean }) {
  return (
    <li className={`bord-kaart${k.looptVast ? ' bord-vast' : ''}`}>
      <Link href={`/klussen/${k.id}`} className="bord-kaart-link">
        <span className="bord-klant">{k.klantNaam}</span>
        <span className="bord-sub">{[k.werk, k.plaats].filter(Boolean).join(' · ') || 'Project'}</span>
      </Link>
      <div className="bord-meta">
        {toonBedrag && k.bedrag !== null && <span className="vd-bedrag">{euro(k.bedrag)}</span>}
        {k.dagen !== null && <span title="Zo lang staat het project al in deze stap">{dagenTekst(k.dagen)}</span>}
        {k.looptVast && <span className="vd-chip chip-rood" title={`Langer dan ${LOOPT_VAST_DAGEN} dagen in deze stap`}>Loopt vast</span>}
      </div>
      <div className="bord-actie">
        {k.actie.soort === 'volgende'
          ? <VolgendeStapKnop klusId={k.id} status={k.actie.status} label={k.actie.label} />
          : <Link href={k.actie.href} className="vd-actie-knop bord-knop">{k.actie.label}</Link>}
      </div>
    </li>
  )
}

export default async function ProjectbordPagina(props: { searchParams: Promise<{ stap?: string }> }) {
  const { stap } = await props.searchParams
  const [{ kaarten, perStap }, session] = await Promise.all([projectbordData(), getSession()])
  const toonBedrag = isEigenaar(rolUitSessie(session ?? {}))
  const filter = STAPPEN.findIndex(s => s.sleutel === stap)
  // Mobiel: één stap tegelijk. Zonder keuze de eerste stap met projecten.
  const mobielStap = filter >= 0 ? filter : Math.max(0, perStap.findIndex(s => s.aantal > 0))
  const kolommen = filter >= 0 ? [filter] : STAPPEN.map((_, i) => i)
  const totaal = kaarten.length

  return (
    <div className="bord">
      <div className="topbar">
        <div>
          <h1 className="page-title">Projectbord</h1>
          <p className="page-sub">
            {totaal === 0 ? 'Geen lopende projecten.' : `${totaal} lopende ${totaal === 1 ? 'project' : 'projecten'}`}
            {filter >= 0 && <> · stap {STAPPEN[filter].label} · <Link href="/projecten/bord" className="vd-meer">Alle stappen</Link></>}
          </p>
        </div>
        <Link href="/klussen" className="btn btn-ghost">
          <Icon name="briefcase" size={16} /> Projectenlijst
        </Link>
      </div>

      {/* Mobiel: stapkeuze (wrapt, geen horizontaal scrollen) + lijst van die stap */}
      <nav aria-label="Stap kiezen" className="bord-stapkeuze">
        {perStap.map((s, i) => (
          <Link key={s.sleutel} href={`/projecten/bord?stap=${s.sleutel}`} aria-current={i === mobielStap ? 'page' : undefined}
            className={`bord-stap-tab${i === mobielStap ? ' actief' : ''}${s.aantal === 0 ? ' leeg' : ''}`}>
            {s.label} <span className="bord-teller">{s.aantal}</span>
          </Link>
        ))}
      </nav>
      <section className="bord-mobiel" aria-label={`Stap ${STAPPEN[mobielStap].label}`}>
        <h2 className="bord-kolom-kop">{STAPPEN[mobielStap].label} <span className="bord-teller">{perStap[mobielStap].aantal}</span></h2>
        {perStap[mobielStap].aantal === 0
          ? <p className="vd-leeg">Geen projecten in deze stap.</p>
          : <ul className="bord-lijst">{kaarten.filter(k => k.stap === mobielStap).map(k => <Kaart key={k.id} k={k} toonBedrag={toonBedrag} />)}</ul>}
      </section>

      {/* Desktop: kolommen per stap */}
      <div className={`bord-kolommen${filter >= 0 ? ' bord-een' : ''}`}>
        {kolommen.map(i => {
          const inStap = kaarten.filter(k => k.stap === i)
          return (
            <section key={STAPPEN[i].sleutel} className="bord-kolom" aria-label={`Stap ${STAPPEN[i].label}`}>
              <h2 className="bord-kolom-kop">
                <Link href={`/projecten/bord?stap=${STAPPEN[i].sleutel}`}>{STAPPEN[i].label}</Link>
                <span className="bord-teller">{inStap.length}</span>
              </h2>
              {inStap.length === 0
                ? <p className="bord-leeg">Leeg</p>
                : <ul className="bord-lijst">{inStap.map(k => <Kaart key={k.id} k={k} toonBedrag={toonBedrag} />)}</ul>}
            </section>
          )
        })}
      </div>
      <p className="bord-voet">
        Afgeronde projecten staan hier niet, behalve nazorg in de laatste 30 dagen. “Loopt vast” = langer dan {LOOPT_VAST_DAGEN} dagen in dezelfde stap.
        “Volgende stap” zet alleen de projectstatus verder; stappen die een handeling vragen linken naar de juiste plek.
      </p>
    </div>
  )
}
