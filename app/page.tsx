export const dynamic = 'force-dynamic'
export const revalidate = 0

import type { Metadata } from 'next'
import Link from 'next/link'
import { getVandaagData, type TeDoenSoort } from '@/lib/dashboard-cache'
import NieuwKnop from '@/components/NieuwKnop'
import Icon from '@/components/Icon'
import { boekhoudKaart } from '@/lib/boekhouding-controle'
import BoekhoudControleKnop from './BoekhoudControleKnop'
import { geldDezeMaand, type GeldMaand } from '@/lib/geld-maand'
import { opvolgItems } from '@/lib/opvolgen'
import { projectbordData } from '@/lib/projectbord'
import { getSession } from '@/lib/session'
import { isEigenaar, rolUitSessie } from '@/lib/producten-shared'
import { maandNaam } from '@/lib/tijd'
import InklapKaart from './InklapKaart'
import OpvolgenLijst from './OpvolgenLijst'

export const metadata: Metadata = { title: 'Vandaag' }

// Startscherm "Vandaag": wat staat er vandaag, wat moet er gebeuren, wie moet ik opvolgen,
// waar staan de projecten. Geldcijfers (Geld deze maand, openstaand bedrag) alleen voor de eigenaar.
// Alles live (geen cache), queries parallel.

const NAAM = 'Ahmet'
const TZ = 'Europe/Amsterdam'

function begroeting(nu: Date) {
  const uur = Number(new Intl.DateTimeFormat('nl-NL', { hour: 'numeric', hour12: false, timeZone: TZ }).format(nu))
  if (uur >= 5 && uur < 12) return 'Goedemorgen'
  if (uur >= 12 && uur < 18) return 'Goedemiddag'
  return 'Goedenavond'
}

function tijd(dt: string) {
  return new Date(dt).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit', timeZone: TZ })
}

function geleden(dt: string) {
  const s = Math.floor((Date.now() - new Date(dt).getTime()) / 1000)
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min geleden`
  if (s < 86400) { const u = Math.round(s / 3600); return `${u} uur geleden` }
  const d = Math.round(s / 86400)
  return d === 1 ? 'gisteren' : `${d} dagen geleden`
}

const BRON: Record<string, string> = { contact: 'website', website: 'website', whatsapp: 'WhatsApp', mail: 'mail', email: 'mail', telefoon: 'telefoon', handmatig: 'handmatig' }
/** "via website", "via WhatsApp" … maar niet "via handmatig" */
const bronTekst = (bron: unknown) => {
  const b = BRON[String(bron ?? '').toLowerCase()] ?? (String(bron ?? '') || 'handmatig')
  return b === 'handmatig' ? 'handmatig ingevoerd' : `via ${b}`
}

const CHIP: Record<TeDoenSoort, string> = {
  te_laat: 'chip-rood', aanvraag: 'chip-blauw', factuur: 'chip-blauw', inkoop: 'chip-groen', verloopt: 'chip-amber', offerte: 'chip-amber',
}

const euro = (n: number) => new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' }).format(n)
const euroRond = (n: number) => new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n)

async function veiligOf<T>(naam: string, p: Promise<T>, terugval: T): Promise<T> {
  try { return await p } catch (err) { console.error(`[vandaag] ${naam}`, err); return terugval }
}

/** Geld — <maand>: 2×2 zoals het ontwerp. Marge staat er bewust niet bij (niet betrouwbaar te berekenen). */
function GeldKaart({ g }: { g: GeldMaand }) {
  const vorige = maandNaam(g.maand.maand === 1 ? 12 : g.maand.maand - 1)
  const v = g.gefactureerd.verschil
  const meervoud = (n: number, een: string, veel: string) => `${n} ${n === 1 ? een : veel}`
  return (
    <>
      <dl className="vd-geld">
        <div>
          <dt>Gefactureerd (ex btw)</dt>
          <dd>
            <span className="vd-bedrag vd-geld-groot">{euroRond(g.gefactureerd.bedrag)}</span>
            <span className={`vd-geld-klein ${v > 0 ? 'vd-plus' : v < 0 ? 'vd-min' : ''}`}>
              {v === 0 ? `gelijk aan ${vorige}` : `${v > 0 ? '▲' : '▼'} ${euroRond(Math.abs(v))} t.o.v. ${vorige}`}
            </span>
          </dd>
        </div>
        <div>
          <dt>Ontvangen</dt>
          <dd>
            <span className="vd-bedrag vd-geld-groot">{euroRond(g.ontvangen.bedrag)}</span>
            <span className="vd-geld-klein">{meervoud(g.ontvangen.aantal, 'betaling', 'betalingen')}</span>
          </dd>
        </div>
        <div>
          <dt><Link href="/facturen?status=verstuurd" className="vd-link">Openstaand (incl. btw)</Link></dt>
          <dd>
            <span className="vd-bedrag vd-geld-groot">{euroRond(g.openstaand.bedrag)}</span>
            {g.teLaat.aantal > 0
              ? <Link href="/facturen?status=te_laat" className="vd-geld-klein vd-rood vd-link">{euroRond(g.teLaat.bedrag)} te laat · {meervoud(g.teLaat.aantal, 'factuur', 'facturen')}</Link>
              : <span className="vd-geld-klein">{meervoud(g.openstaand.aantal, 'factuur', 'facturen')}, niets te laat</span>}
          </dd>
        </div>
        <div>
          <dt><Link href="/offertes?status=gestuurd" className="vd-link">Wacht op akkoord</Link></dt>
          <dd>
            <span className="vd-bedrag vd-geld-groot">{euroRond(g.offertes.bedrag)}</span>
            <span className="vd-geld-klein">{meervoud(g.offertes.aantal, 'offerte', 'offertes')}</span>
          </dd>
        </div>
      </dl>
      <p className="vd-geld-voet">Zelfde cijfers als <Link href="/fiscaal">Boekhouding &amp; cijfers</Link>.</p>
    </>
  )
}

export default async function Vandaag() {
  const session = await getSession()
  const eigenaar = isEigenaar(rolUitSessie(session ?? {}))
  const gebruiker = session?.user ?? 'eigenaar'
  const [{ tellers, teDoen, agenda, aanvragen }, boekhouding, opvolgen, geld, bord] = await Promise.all([
    getVandaagData(),
    boekhoudKaart(),
    veiligOf('opvolgen', opvolgItems(), { items: [], totaal: 0 }),
    eigenaar ? veiligOf<GeldMaand | null>('geld', geldDezeMaand(), null) : Promise.resolve(null),
    veiligOf('projectbord', projectbordData(), { kaarten: [], perStap: [] }),
  ])
  const nu = new Date()
  const datum = nu.toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ })
  const datumKop = datum.charAt(0).toUpperCase() + datum.slice(1)

  const tegels: { label: string; waarde: string; href: string; sub?: string }[] = [
    { label: 'Afspraken vandaag', waarde: String(tellers.afspraken), href: '#agenda' },
    { label: 'Te doen', waarde: String(tellers.teDoen), href: '#te-doen' },
    { label: 'Opvolgen', waarde: String(opvolgen.totaal), href: '#opvolgen' },
    eigenaar && geld
      ? {
          label: 'Openstaand', waarde: euroRond(geld.openstaand.bedrag),
          href: geld.teLaat.aantal > 0 ? '/facturen?status=te_laat' : '/facturen?status=verstuurd',
          sub: geld.teLaat.aantal > 0 ? `${euroRond(geld.teLaat.bedrag)} te laat` : undefined,
        }
      : { label: 'Lopende projecten', waarde: String(tellers.lopend), href: '/projecten/bord' },
  ]
  const maandTitel = geld ? `Geld — ${maandNaam(geld.maand.maand)}` : 'Geld deze maand'
  const opvolgTotaal = opvolgen.totaal

  return (
    <div className="vandaag">
      <header className="vd-kop">
        <div>
          <div className="vd-datum">{datumKop}</div>
          <h1 className="vd-titel">{begroeting(nu)}, {NAAM}</h1>
        </div>
        <NieuwKnop />
      </header>

      <section aria-label="Kort overzicht" className="vd-tegels">
        {tegels.map(t => (
          <Link key={t.label} href={t.href} className="vd-tegel">
            <span className="vd-tegel-label">{t.label}</span>
            <span className="vd-tegel-waarde">{t.waarde}</span>
            {t.sub && <span className="vd-tegel-sub">{t.sub}</span>}
          </Link>
        ))}
      </section>

      {boekhouding && (boekhouding.aantal > 0 || boekhouding.fout) && (
        <section aria-labelledby="boekhouding-kop" className="vd-kaart" style={{ marginBottom: 16, borderLeft: '4px solid var(--red)' }}>
          <div className="vd-kaart-kopregel">
            <h2 id="boekhouding-kop" className="vd-kaart-kop">Boekhouding sluit niet aan</h2>
            <BoekhoudControleKnop />
          </div>
          <p className="vd-actie-uitleg" style={{ margin: '0 0 8px' }}>
            {boekhouding.aantal > 0
              ? `${boekhouding.aantal} ${boekhouding.aantal === 1 ? 'verschil' : 'verschillen'} tussen het CRM en Moneybird. Los dit op vóór de btw-aangifte.`
              : 'De controle met Moneybird is mislukt.'}
            {boekhouding.gecontroleerdOp && ` Laatst gecontroleerd ${geleden(boekhouding.gecontroleerdOp)}.`}
            {boekhouding.fout && ` Fout: ${boekhouding.fout}`}
          </p>
          <ul className="vd-lijst">
            {boekhouding.items.slice(0, 12).map((i, n) => (
              <li key={`${i.soort}-${i.id ?? i.moneybirdId}-${n}`} className="vd-actie">
                <span className={`vd-chip ${i.soort === 'niet_in_moneybird' || i.soort === 'alleen_in_moneybird' ? 'chip-rood' : 'chip-amber'}`}>
                  {i.soort === 'niet_in_moneybird' ? 'Ontbreekt' : i.soort === 'alleen_in_moneybird' ? 'Alleen MB' : i.soort === 'bedrag' ? 'Bedrag' : i.soort === 'status' ? 'Status' : 'Koppeling'}
                </span>
                <div className="vd-actie-tekst"><div className="vd-actie-titel">{i.label}</div></div>
                {i.id
                  ? <Link href={`/facturen/${i.id}`} className="vd-actie-knop">Open</Link>
                  : i.moneybirdId && process.env.MONEYBIRD_ADMIN_ID
                    ? <a href={`https://moneybird.com/${process.env.MONEYBIRD_ADMIN_ID}/sales_invoices/${i.moneybirdId}`} target="_blank" rel="noopener noreferrer" className="vd-actie-knop">Moneybird</a>
                    : null}
              </li>
            ))}
          </ul>
          {boekhouding.items.length > 12 && <p className="vd-actie-uitleg">…en nog {boekhouding.items.length - 12}. Zie ook <Link href="/fiscaal">Fiscaal</Link>.</p>}
        </section>
      )}

      <div className="vd-kolommen">
        <div className="vd-links">
          <section id="opvolgen" aria-labelledby="opvolgen-kop" className="vd-kaart vd-o1">
            <div className="vd-kaart-kopregel">
              <h2 id="opvolgen-kop" className="vd-kaart-kop">Opvolgen</h2>
              <span className="vd-actie-uitleg vd-alleen-laptop">WhatsApp en mail openen met een kant-en-klare tekst — jij drukt op verzenden</span>
              {opvolgTotaal > 0 && <span className="vd-actie-uitleg vd-alleen-telefoon">{opvolgTotaal}</span>}
            </div>
            <OpvolgenLijst items={opvolgen.items} toonBedrag={eigenaar} meer={Math.max(0, opvolgen.totaal - opvolgen.items.length)} />
          </section>

          <section id="te-doen" aria-labelledby="te-doen-kop" className="vd-kaart vd-te-doen vd-o2">
            <div className="vd-kaart-kopregel">
              <h2 id="te-doen-kop" className="vd-kaart-kop">Te doen</h2>
              {teDoen.length > 0 && <span className="vd-actie-uitleg vd-alleen-telefoon">{tellers.teDoen}</span>}
            </div>
            {teDoen.length === 0 ? (
              <p className="vd-leeg">
                <Icon name="check-circle" size={18} /> Niets dringends. Alles is bij.
              </p>
            ) : (
              <ul className="vd-lijst">
                {teDoen.map(i => (
                  <li key={i.sleutel} className="vd-actie">
                    <span className={`vd-chip ${CHIP[i.soort]}`}>{i.label}</span>
                    <div className="vd-actie-tekst">
                      <div className="vd-actie-titel">{i.titel}</div>
                      <div className="vd-actie-uitleg">{i.uitleg}</div>
                    </div>
                    <Link href={i.href} className="vd-actie-knop">{i.knop}</Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="vd-zij">
          {eigenaar && (
            <InklapKaart id="geld" kaart="geld" gebruiker={gebruiker} className="vd-o4" titel={maandTitel}
              rechts={<span className="vd-pil">alleen jij</span>}>
              {geld ? <GeldKaart g={geld} /> : <p className="vd-leeg">De geldcijfers konden niet worden geladen.</p>}
            </InklapKaart>
          )}

          <section id="agenda" aria-labelledby="agenda-kop" className="vd-kaart vd-o3">
            <div className="vd-kaart-kopregel">
              <h2 id="agenda-kop" className="vd-kaart-kop">Agenda</h2>
              <Link href="/agenda" className="vd-meer">Hele agenda</Link>
            </div>
            {agenda.length === 0 ? (
              <p className="vd-leeg">Geen afspraken vandaag.</p>
            ) : (
              <ul className="vd-lijst">
                {agenda.map((a: any) => (
                  <li key={a.id}>
                    <Link href={a.klus_id ? `/klussen/${a.klus_id}` : '/agenda'} className="vd-agenda-regel">
                      <span className="vd-agenda-tijd">{tijd(a.datum_start)}</span>
                      <span className="vd-actie-tekst">
                        <span className="vd-actie-titel">{a.titel}</span>
                        {(a.klant_naam || a.locatie) && (
                          <span className="vd-actie-uitleg">{[a.klant_naam, a.locatie].filter(Boolean).join(', ')}</span>
                        )}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="aanvragen-kop" className="vd-kaart vd-o6">
            <div className="vd-kaart-kopregel">
              <h2 id="aanvragen-kop" className="vd-kaart-kop">Nieuwe aanvragen</h2>
              <Link href="/klussen?status=nieuw" className="vd-meer">Alle</Link>
            </div>
            {aanvragen.length === 0 ? (
              <p className="vd-leeg">Geen nieuwe aanvragen.</p>
            ) : (
              <ul className="vd-lijst">
                {aanvragen.map((k: any) => (
                  <li key={k.id}>
                    <Link href={`/klussen/${k.id}`} className="vd-aanvraag">
                      <span className="vd-actie-titel">{k.type_werk || 'Nieuwe aanvraag'}</span>
                      <span className="vd-actie-uitleg">
                        {[k.klant_naam, k.locatie].filter(Boolean).join(', ')}
                        {' · '}{bronTekst(k.bron)} · {geleden(k.aangemaakt_op)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <section id="projecten-per-fase" aria-labelledby="fase-kop" className="vd-kaart vd-fase-kaart vd-o5">
          <div className="vd-kaart-kopregel">
            <h2 id="fase-kop" className="vd-kaart-kop">Projecten per fase</h2>
            <Link href="/projecten/bord" className="vd-meer"><span className="vd-alleen-laptop">Projectbord openen →</span><span className="vd-alleen-telefoon">Bord →</span></Link>
          </div>
          {bord.kaarten.length === 0 ? (
            <p className="vd-leeg">Geen lopende projecten.</p>
          ) : (
            <ol className="vd-fasen" aria-label="Lopende projecten per fase">
              {bord.perStap.map(st => (
                <li key={st.sleutel}>
                  <Link href={`/projecten/bord?stap=${st.sleutel}`} className={`vd-fase${st.vast > 0 ? ' vast' : ''}`}>
                    <span className="vd-fase-label">{st.sleutel === 'akkoord' ? 'Akkoord' : st.label}</span>
                    <span className="vd-fase-aantal">{st.aantal}</span>
                    {st.vast > 0 && <span className="vd-fase-vast">{st.vast} loopt vast</span>}
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  )
}
