export const dynamic = 'force-dynamic'
export const revalidate = 0

import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { sql } from '@/lib/db'
import { berekenTotalen, formatEuro } from '@/lib/utils'
import StatusBadge from '@/components/StatusBadge'
import Icon from '@/components/Icon'
import OfferteActions from './OfferteActions'
import { idealAan } from '@/lib/betalen'
import OfferteForm from './OfferteForm'
import WhatsAppKnop from './WhatsAppKnop'
import OfferteKoppelen from '@/app/klussen/[id]/OfferteKoppelen'
import crypto from 'crypto'
import { getSession } from '@/lib/session'
import { isEigenaar, regelVoorRol, rolUitSessie } from '@/lib/producten'

export const metadata: Metadata = { title: 'Offerte' }

export default async function OfferteDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ msg?: string }>
}) {
  const { id } = await params
  const { msg } = await searchParams
  const offerteId = parseInt(id)
  if (isNaN(offerteId)) notFound()

  const [offerteRows, factuurRows, afspraakRows] = await Promise.all([
    sql`SELECT o.*, kt.naam AS klant_naam, kt.email AS klant_email, kt.telefoon AS klant_tel,
               ks.type_werk AS klus_type_werk, ks.omschrijving AS klus_omschrijving
        FROM offertes o JOIN klanten kt ON kt.id = o.klant_id
        LEFT JOIN klussen ks ON ks.id = o.klus_id
        WHERE o.id = ${offerteId}`,
    sql`SELECT id, factuurnummer, status, soort, moneybird_id IS NOT NULL AS in_moneybird FROM facturen WHERE offerte_id = ${offerteId} ORDER BY id`,
    sql`SELECT id, afspraaknummer, status, accept_token, sent_at FROM werkafspraken WHERE offerte_id = ${offerteId} ORDER BY aangemaakt_op DESC`.catch(() => []),
  ])

  // Kosten voor deze klant (alle kosten van de klant tonen, gefilterd op klus indien aanwezig)
  const kostenRows = offerteRows[0]?.klant_id
    ? await sql`SELECT k.*, kl.naam AS klant_naam, ks.type_werk AS klus_naam
                FROM kosten k
                LEFT JOIN klanten kl ON kl.id = k.klant_id
                LEFT JOIN klussen ks ON ks.id = k.klus_id
                WHERE k.klant_id = ${offerteRows[0].klant_id}
                ORDER BY k.datum DESC`
    : []

  if (!offerteRows[0]) notFound()
  // Portaal-link moet altijd deelbaar zijn (WhatsApp/kopiëren): token zo nodig aanmaken
  if (!offerteRows[0].accept_token) {
    const upd = await sql`UPDATE offertes SET accept_token = COALESCE(accept_token, ${crypto.randomBytes(32).toString('hex')}) WHERE id = ${offerteId} RETURNING accept_token`
    offerteRows[0].accept_token = upd[0]?.accept_token ?? null
  }
  const offerte = JSON.parse(JSON.stringify(offerteRows[0]))
  // Inkoopprijzen in productregels alleen voor de eigenaar
  const rol = rolUitSessie(await getSession())
  const eigenaar = isEigenaar(rol)
  if (Array.isArray(offerte.regels)) offerte.regels = offerte.regels.map((r: any) => regelVoorRol(r, rol))

  const totalen = berekenTotalen(offerte.regels ?? [], offerte.korting_pct, offerte.btw_pct)
  const siteUrl = process.env.SITE_URL ?? 'https://portaal.ozvoltelektro.nl'
  const acceptUrl = offerte.accept_token ? `${siteUrl}/offerte/${offerte.accept_token}` : null
  const offerteNr = `OZVT-${String(offerte.offertenummer).padStart(4,'0')}`
  // Losse offerte (van vóór "project is leidend"): koppelen aan een project van deze klant
  const projectKeuzes = offerte.klus_id ? [] : JSON.parse(JSON.stringify(
    await sql`SELECT id, type_werk, omschrijving, status FROM klussen WHERE klant_id = ${offerte.klant_id} ORDER BY aangemaakt_op DESC`))
  const vervangenDoor = offerte.vervangen_door_id
    ? (await sql`SELECT id, offertenummer FROM offertes WHERE id = ${offerte.vervangen_door_id}`)[0] ?? null
    : null
  const facturen2 = JSON.parse(JSON.stringify(factuurRows))
  const kosten = JSON.parse(JSON.stringify(kostenRows))
  const afspraken2 = JSON.parse(JSON.stringify(Array.isArray(afspraakRows) ? afspraakRows : []))

  const totaalKosten = kosten.reduce((s: number, k: any) => s + Number(k.bedrag), 0)
  const marge = totalen.naTotaal - totaalKosten
  const margePct = totalen.naTotaal > 0 ? (marge / totalen.naTotaal) * 100 : 0

  const CAT_LABELS: Record<string, string> = {
    materiaal: 'Materiaal', transport: 'Transport', lead: 'Lead',
    software: 'Software', overig: 'Overig',
  }

  return (
    <div>
      <div className="topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Link href="/offertes" className="btn btn-ghost btn-sm">
            <Icon name="arrow-left" size={16} />
          </Link>
          <div>
            <h1 className="page-title">Offerte {offerteNr}</h1>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
              <StatusBadge status={offerte.status} />
              {offerte.aangemaakt_door === 'bot' && <span className="badge badge-bot" title="Concept aangemaakt door de offertebot — controleer voor versturen">door bot</span>}
              <span style={{ color: 'var(--text-soft)', fontSize: '.78rem' }}>{offerte.klant_naam}</span>
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {acceptUrl && (
            <WhatsAppKnop telefoon={offerte.klant_tel} klantNaam={offerte.klant_naam} offerteNr={offerteNr}
              totaal={formatEuro(totalen.inclBtw)} url={acceptUrl} label="WhatsApp" className="btn btn-success btn-sm" />
          )}
        </div>
      </div>

      {msg && <div className="alert alert-ok">{decodeURIComponent(msg)}</div>}

      {offerte.status === 'vervangen' && (
        <div className="alert alert-warn">
          Deze offerte is vervangen{vervangenDoor ? <> door{' '}
            <Link href={`/offertes/${vervangenDoor.id}`} style={{ color: 'inherit', fontWeight: 700 }}>
              OZVT-{String(vervangenDoor.offertenummer).padStart(4, '0')}
            </Link></> : ' door een nieuwere versie'} en kan door de klant niet meer getekend worden.
        </div>
      )}

      {!offerte.klus_id && (
        <OfferteKoppelen offerteId={offerteId} klantId={offerte.klant_id} klantNaam={offerte.klant_naam} projecten={projectKeuzes} />
      )}

      <div className="detail-grid">
        {/* Formulier */}
        <OfferteForm offerte={offerte} offerteId={offerteId} eigenaar={eigenaar} />

        {/* Acties sidebar */}
        <OfferteActions
          offerte={offerte}
          offerteId={offerteId}
          totalen={totalen}
          acceptUrl={acceptUrl}
          facturen={facturen2}
          afspraken={afspraken2}
          idealAan={idealAan()}
        />
      </div>

      {/* Kosten & marge sectie */}
      <div style={{ marginTop: 28 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <h2 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text)', margin: 0 }}>
            Kosten &amp; marge — {offerte.klant_naam}
          </h2>
          <Link href="/kosten" className="btn btn-ghost btn-sm">
            <Icon name="arrow-right" size={15} />
            Alle kosten
          </Link>
        </div>

        {/* Marge samenvatting */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12, marginBottom: 20 }}>
          {[
            { label: 'Offerte ex BTW', value: formatEuro(totalen.naTotaal), color: 'var(--text)' },
            { label: 'Totaal kosten', value: formatEuro(totaalKosten), color: '#dc2626' },
            { label: 'Bruto marge', value: formatEuro(marge), color: marge >= 0 ? '#16a34a' : '#dc2626' },
            { label: 'Marge %', value: `${margePct.toFixed(1)}%`, color: margePct >= 30 ? '#16a34a' : margePct >= 15 ? '#f59e0b' : '#dc2626' },
          ].map(stat => (
            <div key={stat.label} className="card" style={{ padding: '14px 16px' }}>
              <div style={{ fontSize: '.7rem', fontWeight: 700, color: 'var(--text-soft)', textTransform: 'uppercase', letterSpacing: '.08em', marginBottom: 4 }}>{stat.label}</div>
              <div style={{ fontSize: '1.2rem', fontWeight: 900, color: stat.color }}>{stat.value}</div>
            </div>
          ))}
        </div>

        {/* Kostentabel */}
        <div className="card" style={{ padding: 0 }}>
          {kosten.length === 0 ? (
            <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-soft)', fontSize: '.85rem' }}>
              Geen kosten geregistreerd voor deze klant.{' '}
              <Link href="/kosten" style={{ color: 'var(--text)', fontWeight: 600 }}>Kosten toevoegen →</Link>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Datum</th>
                    <th>Categorie</th>
                    <th>Omschrijving</th>
                    <th>Leverancier</th>
                    <th>Klus</th>
                    <th style={{ textAlign: 'right' }}>Bedrag</th>
                  </tr>
                </thead>
                <tbody>
                  {kosten.map((k: any) => (
                    <tr key={k.id}>
                      <td style={{ fontSize: '.82rem', color: 'var(--text-soft)' }}>
                        {new Date(k.datum).toLocaleDateString('nl-NL')}
                      </td>
                      <td>
                        <span style={{ fontSize: '.72rem', fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: 'var(--surface-mute)', color: 'var(--text-2)' }}>
                          {CAT_LABELS[k.categorie] ?? k.categorie}
                        </span>
                      </td>
                      <td style={{ fontWeight: 500 }}>{k.omschrijving}</td>
                      <td style={{ fontSize: '.82rem', color: 'var(--text-soft)' }}>{k.leverancier ?? '—'}</td>
                      <td style={{ fontSize: '.82rem', color: 'var(--text-mute)' }}>{k.klus_naam ?? '—'}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: '#dc2626' }}>
                        {formatEuro(Number(k.bedrag))}
                      </td>
                    </tr>
                  ))}
                  <tr style={{ borderTop: '2px solid #0d1b3e' }}>
                    <td colSpan={5} style={{ fontWeight: 700, fontSize: '.84rem', padding: '10px 12px' }}>Totaal kosten</td>
                    <td style={{ textAlign: 'right', fontWeight: 900, color: '#dc2626', fontSize: '1rem' }}>
                      {formatEuro(totaalKosten)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
