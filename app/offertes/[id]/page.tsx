export const dynamic = 'force-dynamic'
export const revalidate = 0

import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { sql } from '@/lib/db'
import { berekenTotalen, formatEuro } from '@/lib/utils'
import Icon from '@/components/Icon'
import { KnopLink, Melding, StatusLabel } from '@/components/ui'
import s from './editor.module.css'
import OfferteDetail from './OfferteDetail'
import { idealAan } from '@/lib/betalen'
import { margeOverRegels } from '@/lib/producten-shared'
import { mislukteVerzendingen } from '@/lib/verzendlog'
import OfferteKoppelen from '@/app/klussen/[id]/OfferteKoppelen'
import crypto from 'crypto'
import { getSession } from '@/lib/session'
import { regelVoorRol, rolUitSessie } from '@/lib/producten'
import { magMargesZien } from '@/lib/producten-shared'
import { formatDatum } from '@/lib/tijd'
import { haalDossier, type Foto } from '@/lib/project-dossier'
import SchouwingsFotos from './SchouwingsFotos'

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
  // Inkoop/marge zien: eigenaar en meekijk (meekijk kan niets opslaan: proxy geeft 403)
  const eigenaar = magMargesZien(rol)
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

  // Schouwingsfoto's van het project: alleen voor Ahmet als geheugensteun, nooit automatisch naar de klant
  const schouwingFotos: Foto[] = offerte.klus_id ? (await haalDossier(Number(offerte.klus_id)).catch(() => null))?.fotos ?? [] : []

  const verzendFouten = (await mislukteVerzendingen('offerte', [offerteId])).map(f => ({ fout: f.fout, op: f.op, ontvanger: f.ontvanger }))

  // Kosten = geboekte kosten van de klant + inkoop van de productregels (inkoop_ex, alleen bekend voor de eigenaar).
  // Eerder telde alleen de kostentabel mee, waardoor een offerte met € 100 inkoop "100% marge" toonde.
  const productInkoop = margeOverRegels(offerte.regels ?? [])
  const kostenGeboekt = kosten.reduce((s: number, k: any) => s + Number(k.bedrag), 0)
  const totaalKosten = kostenGeboekt + productInkoop.inkoop
  const marge = totalen.naTotaal - totaalKosten
  const margePct = totalen.naTotaal > 0 ? (marge / totalen.naTotaal) * 100 : 0

  const CAT_LABELS: Record<string, string> = {
    materiaal: 'Materiaal', transport: 'Transport', lead: 'Lead',
    software: 'Software', overig: 'Overig',
  }

  // Kosten & marge (intern): samenvatting zichtbaar, details inklapbaar
  const kostenBlok = (
    <details className={`${s.kaart} ${s.inklap}`}>
      <summary>
        <span>
          Kosten &amp; marge
          <span style={{ fontSize: '.84rem', fontWeight: 500, color: 'var(--kleur-gedempt)', marginLeft: 10 }}>
            kosten {formatEuro(totaalKosten)} · marge <span style={{ color: marge >= 0 ? 'var(--green)' : 'var(--red)', fontWeight: 700 }}>{formatEuro(marge)} ({margePct.toFixed(1).replace('.', ',')}%)</span>
          </span>
        </span>
      </summary>

      <div className="vd-tegels lijst-tegels">
        {[
          { label: 'Offerte ex btw', value: formatEuro(totalen.naTotaal), color: undefined },
          ...(productInkoop.aantalRegels > 0 ? [{ label: 'Inkoop productregels', value: formatEuro(productInkoop.inkoop), color: 'var(--red)' }] : []),
          { label: 'Kosten klant', value: formatEuro(kostenGeboekt), color: 'var(--red)' },
          { label: 'Bruto marge', value: formatEuro(marge), color: marge >= 0 ? 'var(--green)' : 'var(--red)' },
          { label: 'Marge %', value: `${margePct.toFixed(1).replace('.', ',')}%`, color: margePct >= 30 ? 'var(--green)' : margePct >= 15 ? '#f59e0b' : 'var(--red)' },
        ].map(stat => (
          <div key={stat.label} className="vd-tegel" style={{ cursor: 'default' }}>
            <span className="vd-tegel-label">{stat.label}</span>
            <span className="vd-tegel-waarde" style={stat.color ? { color: stat.color } : undefined}>{stat.value}</span>
          </div>
        ))}
      </div>

      {eigenaar && productInkoop.zonderInkoop > 0 && (
        <div style={{ fontSize: '.8rem', color: 'var(--text-soft)', marginBottom: 8 }}>
          {productInkoop.zonderInkoop} productregel{productInkoop.zonderInkoop === 1 ? '' : 's'} zonder inkoopprijs telt niet mee in de kosten.
        </div>
      )}
      {kosten.length === 0 ? (
        <div style={{ fontSize: '.86rem', color: 'var(--text-soft)' }}>
          Geen kosten geregistreerd voor {offerte.klant_naam}.{' '}
          <Link href="/kosten" style={{ color: 'var(--accent)', fontWeight: 600 }}>Kosten toevoegen →</Link>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Datum</th><th>Categorie</th><th>Omschrijving</th><th>Leverancier</th><th>Project</th>
                <th style={{ textAlign: 'right' }}>Bedrag</th>
              </tr>
            </thead>
            <tbody>
              {kosten.map((k: any) => (
                <tr key={k.id} style={{ cursor: 'default' }}>
                  <td style={{ fontSize: '.82rem', color: 'var(--text-soft)' }}>{formatDatum(k.datum)}</td>
                  <td><span className="vd-chip chip-blauw">{CAT_LABELS[k.categorie] ?? k.categorie}</span></td>
                  <td style={{ fontWeight: 500 }}>{k.omschrijving}</td>
                  <td style={{ fontSize: '.82rem', color: 'var(--text-soft)' }}>{k.leverancier ?? '—'}</td>
                  <td style={{ fontSize: '.82rem', color: 'var(--text-mute)' }}>{k.klus_naam ?? '—'}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatEuro(Number(k.bedrag))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div style={{ textAlign: 'right', marginTop: 10 }}>
        <Link href="/kosten" className="vd-meer">Alle kosten →</Link>
      </div>
    </details>
  )

  return (
    <div>
      <header className={s.kop}>
        <div style={{ minWidth: 0 }}>
          {offerte.klus_id ? (
            <Link href={`/klussen/${offerte.klus_id}`} className={s.terug}>
              <Icon name="arrow-left" size={14} /> Project: {offerte.klus_type_werk || `#${offerte.klus_id}`} — {offerte.klant_naam}
            </Link>
          ) : (
            <Link href="/offertes" className={s.terug}><Icon name="arrow-left" size={14} /> Offertes</Link>
          )}
          <div className={s.titelRij}>
            <h1 className={s.titel}>{offerteNr}</h1>
            <StatusLabel status={offerte.status} />
            {offerte.aangemaakt_door === 'bot' && (
              <StatusLabel toon="oranje" title="Concept aangemaakt door de offertebot — controleer voor versturen">door bot</StatusLabel>
            )}
          </div>
          <div className={s.sub}>
            <Link href={`/klanten/${offerte.klant_id}`}>{offerte.klant_naam}</Link>
            {offerte.klant_email && <> · {offerte.klant_email}</>}
            {' · '}{formatDatum(offerte.datum)}
            {offerte.geldig_tot && <> · geldig tot {formatDatum(offerte.geldig_tot)}</>}
          </div>
        </div>
        <div className={s.kopKnoppen}>
          <KnopLink href={`/api/offertes/${offerteId}/pdf`} target="_blank" rel="noopener noreferrer" soort="rustig" icoon={<Icon name="download" size={16} />}>
            PDF
          </KnopLink>
        </div>
      </header>

      {msg && <Melding soort="succes" style={{ marginBottom: 16 }}>{decodeURIComponent(msg)}</Melding>}

      {offerte.status === 'vervangen' && (
        <Melding soort="waarschuwing" style={{ marginBottom: 16 }}>
          Deze offerte is vervangen{vervangenDoor ? <> door{' '}
            <Link href={`/offertes/${vervangenDoor.id}`} style={{ color: 'inherit', fontWeight: 700 }}>
              OZVT-{String(vervangenDoor.offertenummer).padStart(4, '0')}
            </Link></> : ' door een nieuwere versie'} en kan door de klant niet meer getekend worden.
        </Melding>
      )}

      {!offerte.klus_id && (
        <OfferteKoppelen offerteId={offerteId} klantId={offerte.klant_id} klantNaam={offerte.klant_naam} projecten={projectKeuzes} />
      )}

      {/* Formulier + zijbalk; het totaal rekent live mee. Kosten & marge (intern) komt onder de inhoud. */}
      <OfferteDetail
        offerte={offerte}
        offerteId={offerteId}
        eigenaar={eigenaar}
        totalen={totalen}
        acceptUrl={acceptUrl}
        facturen={facturen2}
        afspraken={afspraken2}
        idealAan={idealAan()}
        verzendFouten={verzendFouten}
        kostenBlok={kostenBlok}
        fotoBlok={schouwingFotos.length > 0 ? <SchouwingsFotos fotos={schouwingFotos} klusId={Number(offerte.klus_id)} /> : undefined}
      />
    </div>
  )
}
