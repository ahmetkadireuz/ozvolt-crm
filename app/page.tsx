export const dynamic = 'force-dynamic'
export const revalidate = 0

import type { Metadata } from 'next'
import Link from 'next/link'
import { getVandaagData, type TeDoenSoort } from '@/lib/dashboard-cache'
import NieuwKnop from '@/components/NieuwKnop'
import Icon from '@/components/Icon'
import { boekhoudKaart } from '@/lib/boekhouding-controle'
import BoekhoudControleKnop from './BoekhoudControleKnop'

export const metadata: Metadata = { title: 'Vandaag' }

// Startscherm "Vandaag": wat staat er vandaag, wat moet er gebeuren. Bewust géén bedragen
// (die staan op Boekhouding & cijfers, /cijfers).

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

export default async function Vandaag() {
  const [{ tellers, teDoen, agenda, aanvragen }, boekhouding] = await Promise.all([getVandaagData(), boekhoudKaart()])
  const nu = new Date()
  const datum = nu.toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ })
  const datumKop = datum.charAt(0).toUpperCase() + datum.slice(1)

  const tegels = [
    { label: 'Afspraken vandaag', waarde: tellers.afspraken, href: '#agenda' },
    { label: 'Te doen', waarde: tellers.teDoen, href: '#te-doen' },
    { label: 'Lopende projecten', waarde: tellers.lopend, href: '/klussen' },
    { label: 'Nieuwe aanvragen', waarde: tellers.nieuw, href: '/klussen?status=nieuw' },
  ]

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
        <section id="te-doen" aria-labelledby="te-doen-kop" className="vd-kaart vd-te-doen">
          <h2 id="te-doen-kop" className="vd-kaart-kop">Te doen</h2>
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

        <div className="vd-zij">
          <section id="agenda" aria-labelledby="agenda-kop" className="vd-kaart">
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

          <section aria-labelledby="aanvragen-kop" className="vd-kaart">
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
      </div>
    </div>
  )
}
