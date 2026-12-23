export const dynamic = 'force-dynamic'
export const revalidate = 0

import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { sql } from '@/lib/db'
import { ensureProjectbeheerTables } from '@/lib/projectbeheer'
import StatusBadge from '@/components/StatusBadge'
import Icon from '@/components/Icon'
import KlusActions from './KlusActions'
import KlusInlineEditor from './KlusInlineEditor'
import KlusKebabMenu from './KlusKebabMenu'
import PuntenEditor from './PuntenEditor'
import OfferteKoppelen from './OfferteKoppelen'
import FactuurKoppelen from './FactuurKoppelen'
import ProjectKlantWijzigen from './ProjectKlantWijzigen'
import { Stappenbalk, SchouwingKaart, OpleveringKaart, FactuurUitOfferteKnop } from './ProjectDossier'
import { klantOpties } from '@/lib/klanten'
import { AFGESLOTEN_OFFERTE_STATUSSEN } from '@/lib/offertes'
import { berekenTotalen, formatEuro } from '@/lib/utils'
import { mislukteVerzendingen } from '@/lib/verzendlog'
import { getSession } from '@/lib/session'
import { magMargesZien, margeOverRegels, rolUitSessie } from '@/lib/producten-shared'
import {
  OPLEVER_PUNTEN, RAPPORT_GETEKEND, SCHOUWING_VELDEN, SOORT_LABEL, STAPPEN,
  haalAantekeningen, haalDossier, projectSoort,
} from '@/lib/project-dossier'
import { stapStand, type StapKlaar } from '@/lib/projectbord-stappen'
import { formatDagMaand } from '@/lib/tijd'
import { EindfactuurVersturen, type EindfactuurInfo } from '@/app/facturen/[id]/DefinitiefKnoppen'
import { eindfactuurVersturenGeblokkeerd, factuurLabel, leesBetaaltermijnen } from '@/lib/facturen'

export const metadata: Metadata = { title: 'Project' }

const STATUSES = ['nieuw','in_behandeling','offerte_gestuurd','gepland','afgerond']
const STATUS_LABELS: Record<string, string> = {
  nieuw: 'Nieuw', in_behandeling: 'In behandeling',
  offerte_gestuurd: 'Offerte gestuurd', gepland: 'Gepland', afgerond: 'Afgerond',
}

const offerteNr = (n: number) => `OZVT-${String(n).padStart(4, '0')}`
const datumKort = (d: string | Date) => formatDagMaand(d)
const regelsVan = (v: unknown): any[] => (Array.isArray(v) ? v : [])
const soortFactuur = (f: any) => (f.soort === 'voorschot' ? 'Voorschot 50%' : f.soort === 'eind' ? 'Eindfactuur' : f.soort === 'credit' ? 'Creditnota' : 'Factuur')

export default async function KlusDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ msg?: string }>
}) {
  const { id } = await params
  const { msg } = await searchParams
  const klusId = parseInt(id)
  if (isNaN(klusId)) notFound()

  // Alles in één ronde naar de database; optionele onderdelen mogen falen zonder de pagina te breken
  await ensureProjectbeheerTables()
  const leeg = () => [] as any[]
  const [klusRows, offertesRows, facturenRows, ongekoppeldeOffertes, ongekoppeldeFacturen, siblingRows,
         documentenRows, portaalRows, rapporten, inkoopRows, klanten, dossier, aantekeningen, session] = await Promise.all([
    sql`
      SELECT k.*, kt.id AS klant_id, kt.naam AS klant_naam,
             kt.email AS klant_email, kt.telefoon AS klant_tel,
             kt.type AS klant_type, kt.locatie AS klant_locatie
      FROM klussen k JOIN klanten kt ON kt.id = k.klant_id
      WHERE k.id = ${klusId}
    `,
    sql`SELECT * FROM offertes WHERE klus_id = ${klusId} ORDER BY datum DESC, id DESC`,
    sql`SELECT * FROM facturen WHERE klus_id = ${klusId} ORDER BY factuurdatum ASC, id ASC`,
    sql`SELECT id, offertenummer FROM offertes WHERE klus_id IS NULL AND klant_id = (SELECT klant_id FROM klussen WHERE id = ${klusId}) ORDER BY datum DESC`,
    sql`SELECT id, factuurnummer FROM facturen WHERE (klus_id IS NULL OR klus_id <> ${klusId}) AND klant_id = (SELECT klant_id FROM klussen WHERE id = ${klusId}) ORDER BY factuurdatum DESC`,
    sql`SELECT id, type_werk, status, aangemaakt_op FROM klussen WHERE klant_id = (SELECT klant_id FROM klussen WHERE id = ${klusId}) AND id != ${klusId} ORDER BY aangemaakt_op DESC LIMIT 5`,
    sql`SELECT id, naam, url, aangemaakt_op FROM groenverklaringen WHERE klant_id = (SELECT klant_id FROM klussen WHERE id = ${klusId}) ORDER BY aangemaakt_op DESC`.catch(leeg),
    // portaal_punten kolom kan nog niet bestaan — veilig ophalen
    sql`SELECT portaal_punten FROM klussen WHERE id = ${klusId}`.catch(leeg),
    sql`SELECT id, titel, type, getekend_op, aangemaakt_op FROM opleveringsrapporten WHERE klus_id = ${klusId} ORDER BY aangemaakt_op DESC`,
    sql`
      SELECT COUNT(*)::int AS totaal, COUNT(*) FILTER (WHERE i.afgevinkt)::int AS klaar
      FROM inkoop_items i JOIN inkoop_lijsten l ON l.id = i.lijst_id WHERE l.klus_id = ${klusId}
    `.catch(leeg),
    klantOpties(),
    haalDossier(klusId),
    haalAantekeningen(klusId),
    getSession(),
  ])
  const klus = klusRows[0]
  if (!klus) notFound()

  // Inkoop en marge: eigenaar en meekijk (boekhouder)
  const eigenaar = magMargesZien(rolUitSessie(session))
  const documenten: any[] = documentenRows
  const portaalPunten: any[] = Array.isArray(portaalRows[0]?.portaal_punten) ? portaalRows[0].portaal_punten : []
  const soort = projectSoort(klus)

  // Leidende offerte: de getekende, anders de lopende, anders de nieuwste die niet vervangen is
  const offertes = offertesRows as any[]
  const getekend = offertes.find(o => o.accepted_at || o.status === 'geaccepteerd')
  const actieveOfferte = offertes.find(o => !o.accepted_at && !AFGESLOTEN_OFFERTE_STATUSSEN.includes(o.status))
  const leidend = getekend ?? actieveOfferte ?? offertes.find(o => o.status !== 'vervangen') ?? null
  const leidendRegels = regelsVan(leidend?.regels)
  const leidendTotaal = leidend ? berekenTotalen(leidendRegels, Number(leidend.korting_pct ?? 0), Number(leidend.btw_pct ?? 21)) : null
  const facturen = facturenRows as any[]

  // Leveranciers van de producten in de offerte (alleen eigenaar)
  const productIds = Array.from(new Set(leidendRegels.map(r => Number(r?.product_id)).filter(n => Number.isFinite(n) && n > 0)))
  const leveranciers: Record<number, string | null> = {}
  if (eigenaar && productIds.length) {
    const rows = await sql`SELECT id, leverancier FROM producten WHERE id = ANY(${productIds}::int[])`.catch(leeg)
    for (const r of rows as any[]) leveranciers[r.id] = r.leverancier ?? null
  }
  const marge = margeOverRegels(leidendRegels)

  // ── Stappen ──
  const voorschot = facturen.find(f => f.soort === 'voorschot')
  // 50/50 (keuze b): de eindfactuur blijft concept tot oplevering; hier de knop "Eindfactuur versturen"
  const eindConcept = facturen.find(f => f.soort === 'eind' && f.status === 'concept')
  let eindfactuur: EindfactuurInfo | null = null
  if (eindConcept) {
    const vs = facturen.find(f => f.id === eindConcept.gekoppelde_factuur_id) ?? null
    const klantEmail = (await sql`SELECT email FROM klanten WHERE id = ${eindConcept.klant_id}`.catch(leeg))[0]?.email
    eindfactuur = {
      eindId: eindConcept.id,
      label: factuurLabel(eindConcept),
      concept: true,
      blokkade: eindfactuurVersturenGeblokkeerd(eindConcept, vs),
      termijnDagen: (await leesBetaaltermijnen()).eind,
      heeftEmail: !!klantEmail,
    }
  }
  const akkoordKlaar = !!getekend && (!getekend.betaling_50_50 || voorschot?.status === 'betaald' || !!voorschot?.tikkie_betaald_op)
  const inkoop = inkoopRows[0] as { totaal: number; klaar: number } | undefined
  const rapportGetekend = (rapporten as any[]).find(r => r.getekend_op)
  const punten = OPLEVER_PUNTEN[soort].map(p => {
    const stand = dossier.oplevering[p.sleutel] ?? { gedaan: false }
    const automatisch = p.sleutel === RAPPORT_GETEKEND
    return {
      ...p,
      automatisch,
      gedaan: automatisch ? !!rapportGetekend : !!stand.gedaan,
      waarde: stand.waarde ?? '',
      op: automatisch ? (rapportGetekend?.getekend_op ? new Date(rapportGetekend.getekend_op).toISOString() : undefined) : stand.op,
    }
  })
  const gedaan: Record<string, { klaar: boolean; uitleg: string }> = {
    aanvraag: { klaar: true, uitleg: `Binnengekomen op ${datumKort(klus.aangemaakt_op)}` },
    schouwing: { klaar: !!dossier.schouwing_op, uitleg: dossier.schouwing_op ? `Gedaan op ${datumKort(dossier.schouwing_op)}` : 'Zet "Schouwing" op gedaan in het blok Schouwing' },
    offerte: { klaar: offertes.some(o => o.sent_at || ['gestuurd', 'geaccepteerd'].includes(o.status)), uitleg: 'Klaar zodra een offerte verstuurd is' },
    akkoord: { klaar: akkoordKlaar, uitleg: getekend?.betaling_50_50 ? 'Klaar zodra de offerte getekend en het voorschot betaald is' : 'Klaar zodra de klant de offerte getekend heeft' },
    inkoop: { klaar: !!dossier.stappen.inkoop || (!!inkoop && inkoop.totaal > 0 && inkoop.klaar === inkoop.totaal), uitleg: 'Tik om af te vinken (of vink alle inkoopregels van dit project af)' },
    installatie: { klaar: !!dossier.stappen.installatie, uitleg: 'Tik om af te vinken' },
    oplevering: { klaar: punten.every(p => p.gedaan), uitleg: 'Klaar zodra de opleverlijst helemaal is afgevinkt' },
    nazorg: { klaar: !!dossier.stappen.nazorg, uitleg: 'Tik om af te vinken' },
  }
  // De stappen lopen alleen vooruit: staat het project al verder (een latere stap is klaar, of de
  // projectstatus zegt het, bv. 'gepland' = akkoord, 'afgerond' = oplevering), dan tellen de stappen
  // daarvoor als gepasseerd. Zo blijft de balk gelijk met de status (lib/projectstatus.ts).
  // Zelfde afleiding als het projectbord (lib/projectbord-stappen.ts)
  const { verste, eersteOpen } = stapStand(
    Object.fromEntries(STAPPEN.map(s => [s.sleutel, gedaan[s.sleutel].klaar])) as StapKlaar, klus.status,
  )
  const isKlaar = (i: number) => gedaan[STAPPEN[i].sleutel].klaar || i <= verste
  const stappen = STAPPEN.map((s, i) => {
    const echt = gedaan[s.sleutel].klaar
    const gepasseerd = !echt && i <= verste
    return {
      sleutel: s.sleutel, label: s.label,
      // Een gepasseerde stap hoeft niet meer afgevinkt te worden (en kan niet terug)
      handmatig: s.handmatig && !gepasseerd,
      gedaan: isKlaar(i), huidig: i === eersteOpen,
      uitleg: gepasseerd ? 'Gepasseerd: het project staat al verder' : gedaan[s.sleutel].uitleg,
    }
  })

  // ── Tijdlijn ──
  const tijdlijn: { op: string; tekst: string }[] = [
    { op: new Date(klus.aangemaakt_op).toISOString(), tekst: `Aanvraag${klus.bron && klus.bron !== 'handmatig' ? ` via ${klus.bron}` : ''}` },
  ]
  if (dossier.schouwing_op) tijdlijn.push({ op: dossier.schouwing_op, tekst: 'Schouwing gedaan' })
  for (const o of offertes) {
    if (o.sent_at) tijdlijn.push({ op: new Date(o.sent_at).toISOString(), tekst: `Offerte ${offerteNr(o.offertenummer)} verstuurd` })
    if (o.accepted_at) tijdlijn.push({ op: new Date(o.accepted_at).toISOString(), tekst: `Offerte ${offerteNr(o.offertenummer)} getekend` })
  }
  for (const f of facturen) tijdlijn.push({ op: new Date(f.factuurdatum).toISOString(), tekst: `${soortFactuur(f)} ${f.factuurnummer ?? '(concept)'} gemaakt` })
  for (const [k, op] of Object.entries(dossier.stappen)) {
    const s = STAPPEN.find(x => x.sleutel === k)
    if (s && op) tijdlijn.push({ op: String(op), tekst: `${s.label} afgevinkt` })
  }
  if (rapportGetekend?.getekend_op) tijdlijn.push({ op: new Date(rapportGetekend.getekend_op).toISOString(), tekst: 'Opleverrapport getekend' })
  // Mislukte mails (offerte/factuur): zichtbaar in de tijdlijn; status en Verstuurd-tijd bleven ongewijzigd
  const [offerteFouten, factuurFouten] = await Promise.all([
    mislukteVerzendingen('offerte', offertes.map(o => Number(o.id))),
    mislukteVerzendingen('factuur', facturen.map((f: any) => Number(f.id))),
  ])
  for (const v of offerteFouten) {
    const o = offertes.find(x => Number(x.id) === v.ref_id)
    if (o) tijdlijn.push({ op: new Date(v.op).toISOString(), tekst: `Versturen offerte ${offerteNr(o.offertenummer)} mislukt` })
  }
  for (const v of factuurFouten) {
    const f = (facturen as any[]).find(x => Number(x.id) === v.ref_id)
    if (f) tijdlijn.push({ op: new Date(v.op).toISOString(), tekst: `Versturen ${soortFactuur(f).toLowerCase()} ${f.factuurnummer} mislukt` })
  }
  tijdlijn.sort((a, b) => b.op.localeCompare(a.op))

  // ── Kop ──
  const tel = (klus.klant_tel ?? '').replace(/[^0-9+]/g, '')
  const telWA = tel.startsWith('0') ? '31' + tel.slice(1) : tel.replace(/^\+/, '')
  const waUrl = `https://wa.me/${telWA}?text=${encodeURIComponent(`Hallo ${klus.klant_naam}, hier is Ozvolt Elektrotechniek over uw aanvraag.`)}`
  const titel = klus.type_werk ? `${klus.type_werk} — ${klus.klant_naam}` : klus.klant_naam

  return (
    <div>
      <header className="doc-kop">
        <div style={{ minWidth: 0 }}>
          <Link href="/klussen" className="doc-terug"><Icon name="arrow-left" size={14} /> Projecten</Link>
          <h1 className="doc-titel">
            {titel}
            {soort !== 'standaard' && <span className="vd-chip chip-blauw">{SOORT_LABEL[soort]}</span>}
            <StatusBadge status={klus.status} />
          </h1>
          <div className="doc-sub">
            {[
              klus.klant_locatie,
              klus.klant_tel && <a key="t" href={`tel:${klus.klant_tel}`}>{klus.klant_tel}</a>,
              klus.klant_email && <a key="e" href={`mailto:${klus.klant_email}`}>{klus.klant_email}</a>,
              <Link key="k" href={`/klanten/${klus.klant_id}`}>klantprofiel</Link>,
            ].filter(Boolean).map((x, i) => <span key={i}>{i > 0 ? ' · ' : ''}{x}</span>)}
          </div>
        </div>
        <div className="doc-kop-acties">
          {klus.klant_tel && (
            <a href={waUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm" title="WhatsApp">
              <Icon name="whatsapp" size={16} />
              WhatsApp
            </a>
          )}
          <Link href={`/offertes/nieuw?klus=${klusId}`} className="btn btn-primary btn-sm"
            title={actieveOfferte ? `Nieuwe versie van ${offerteNr(actieveOfferte.offertenummer)}` : undefined}>
            <Icon name="file-text" size={15} />
            {actieveOfferte ? 'Nieuwe offerteversie' : 'Offerte maken'}
          </Link>
          <KlusKebabMenu klusId={klusId} klantNaam={klus.klant_naam} />
        </div>
      </header>

      {msg && <div className="alert alert-ok">{decodeURIComponent(msg)}</div>}

      <div style={{ marginBottom: 12 }}>
        <Stappenbalk klusId={klusId} stappen={stappen} />
      </div>

      <div className="doc-grid">
        {/* Links: werk */}
        <div className="doc-hoofd">
          <SchouwingKaart
            klusId={klusId}
            soort={soort}
            vast={dossier.schouwing_vast}
            velden={SCHOUWING_VELDEN[soort]}
            waarden={dossier.schouwing}
            schouwingOp={dossier.schouwing_op}
            fotos={dossier.fotos}
            aantekeningen={aantekeningen}
            oudeNotities={klus.notities || null}
          />

          {/* Producten uit de offerte, met inkoop en marge (alleen eigenaar) */}
          {eigenaar && leidend && leidendRegels.length > 0 && (
            <section className="zk" aria-label="Producten">
              <div className="zk-kop">
                <span>Producten</span>
                <Link href={`/offertes/${leidend.id}`} className="vd-meer" style={{ fontSize: '.8rem' }}>{offerteNr(leidend.offertenummer)} →</Link>
              </div>
              <div className="table-wrap pd-tabel-wrap">
                <table className="pd-tabel">
                  <thead>
                    <tr><th>Product</th><th>Inkoop</th><th>Verkoop</th><th>Marge</th></tr>
                  </thead>
                  <tbody>
                    {leidendRegels.map((r, i) => {
                      const aantal = Number(r.aantal ?? 0)
                      const verkoop = aantal * Number(r.prijs ?? 0)
                      const inkoop = typeof r.inkoop_ex === 'number' ? aantal * r.inkoop_ex : null
                      const pct = inkoop !== null && verkoop > 0 ? Math.round(((verkoop - inkoop) / verkoop) * 1000) / 10 : null
                      const lev = r.product_id ? leveranciers[Number(r.product_id)] : null
                      return (
                        <tr key={i}>
                          <td>
                            <div style={{ fontWeight: 600 }}>{aantal !== 1 ? `${aantal.toLocaleString('nl-NL')} × ` : ''}{r.omschrijving || '—'}</div>
                            {lev && <div style={{ fontSize: '.74rem', color: 'var(--text-soft)' }}>Leverancier {lev}</div>}
                          </td>
                          <td>{inkoop !== null ? formatEuro(inkoop) : <span style={{ color: 'var(--text-faint)' }}>—</span>}</td>
                          <td style={{ fontWeight: 600 }}>{formatEuro(verkoop)}</td>
                          <td style={{ color: pct === null ? 'var(--text-faint)' : pct >= 0 ? 'var(--green)' : 'var(--red)' }}>
                            {pct !== null ? `${String(pct).replace('.', ',')}%` : '—'}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td>Totaal ex btw</td>
                      <td>{marge.aantalRegels ? formatEuro(marge.inkoop) : '—'}</td>
                      <td>{formatEuro(leidendTotaal?.naTotaal ?? 0)}</td>
                      <td style={{ color: 'var(--green)' }}>{marge.aantalRegels ? formatEuro(marge.marge) : '—'}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              {/* Telefoon: één regel per product */}
              <div className="pd-lijst">
                {leidendRegels.map((r, i) => {
                  const aantal = Number(r.aantal ?? 0)
                  const verkoop = aantal * Number(r.prijs ?? 0)
                  const inkoop = typeof r.inkoop_ex === 'number' ? aantal * r.inkoop_ex : null
                  const pct = inkoop !== null && verkoop > 0 ? Math.round(((verkoop - inkoop) / verkoop) * 1000) / 10 : null
                  return (
                    <div key={i} className="pd-lijst-regel">
                      <div style={{ fontWeight: 600 }}>{aantal !== 1 ? `${aantal.toLocaleString('nl-NL')} × ` : ''}{r.omschrijving || '—'}</div>
                      <div>
                        verkoop <strong style={{ color: 'var(--text)' }}>{formatEuro(verkoop)}</strong>
                        {inkoop !== null && <> · inkoop {formatEuro(inkoop)} · <span style={{ color: pct !== null && pct >= 0 ? 'var(--green)' : 'var(--red)', fontWeight: 600 }}>{pct !== null ? `${String(pct).replace('.', ',')}%` : ''}</span></>}
                      </div>
                    </div>
                  )
                })}
                <div className="pd-lijst-regel" style={{ borderBottom: 0, fontWeight: 700 }}>
                  <div>Totaal ex btw {formatEuro(leidendTotaal?.naTotaal ?? 0)}</div>
                  {marge.aantalRegels > 0 && <div>inkoop {formatEuro(marge.inkoop)} · marge <span style={{ color: 'var(--green)' }}>{formatEuro(marge.marge)}</span></div>}
                </div>
              </div>
              <div className="zk-uitleg">
                Marge over de regels met een inkoopprijs ({marge.aantalRegels} van {leidendRegels.length}). Inkoop en marge zijn alleen voor jou; de klant ziet alleen de verkoopprijs.
              </div>
            </section>
          )}

          <KlusInlineEditor
            klusId={klusId}
            initial={{ type_werk: klus.type_werk, product: klus.product, omschrijving: klus.omschrijving }}
          />

          {/* Afspraken voor klantportaal */}
          <PuntenEditor klusId={klusId} initialPunten={portaalPunten} />

          {ongekoppeldeOffertes.length > 0 && (
            <OfferteKoppelen klusId={klusId} offertes={ongekoppeldeOffertes as { id: number; offertenummer: number }[]} />
          )}
          {ongekoppeldeFacturen.length > 0 && (
            <FactuurKoppelen klusId={klusId} facturen={ongekoppeldeFacturen as { id: number; factuurnummer: string }[]} />
          )}
        </div>

        {/* Rechts: geld, oplevering, tijdlijn, status */}
        <div className="doc-zij">
          <section className="zk" aria-label="Geld">
            <h2 className="zk-kop">Geld</h2>
            {leidend ? (
              <>
                <Link href={`/offertes/${leidend.id}`} className="zk-regel" style={{ textDecoration: 'none' }}>
                  <span>Offerte {offerteNr(leidend.offertenummer)}</span>
                  <span><StatusBadge status={leidend.status} /></span>
                </Link>
                <div className="zk-regel"><span>Bedrag incl. btw</span><span>{formatEuro(leidendTotaal?.inclBtw ?? 0)}</span></div>
                <div className="zk-regel"><span>Betaalplan</span><span>{leidend.betaling_50_50 ? '50% / 50%' : 'In één keer'}</span></div>
                {eigenaar && marge.aantalRegels > 0 && (
                  <div className="zk-regel"><span>Marge producten</span><span style={{ color: 'var(--green)' }}>{formatEuro(marge.marge)}{marge.margePct !== null ? ` (${String(marge.margePct).replace('.', ',')}%)` : ''}</span></div>
                )}
              </>
            ) : (
              <div style={{ fontSize: '.84rem', color: 'var(--text-soft)' }}>Nog geen offerte.</div>
            )}

            {facturen.length > 0 && (
              <>
                <div className="zk-label" style={{ marginTop: 10 }}>Facturen</div>
                {facturen.map(f => (
                  <Link key={f.id} href={`/facturen/${f.id}`} className="zk-link">
                    <span>
                      <strong>{soortFactuur(f)}</strong>
                      <span style={{ display: 'block', fontSize: '.74rem', color: 'var(--text-soft)' }}>{f.factuurnummer ?? 'Concept'} · {formatEuro(berekenTotalen(regelsVan(f.regels), 0, Number(f.btw_pct ?? 21)).inclBtw)}</span>
                    </span>
                    <StatusBadge status={f.status} />
                  </Link>
                ))}
              </>
            )}

            {eindfactuur && (
              <div style={{ marginTop: 10 }}>
                <EindfactuurVersturen info={eindfactuur} />
              </div>
            )}

            <div className="zk-knoppen" style={{ marginTop: 10 }}>
              {leidend && facturen.length === 0 && (getekend || ['gestuurd', 'verlopen'].includes(leidend.status)) && (
                <FactuurUitOfferteKnop offerteId={leidend.id} geaccepteerd={!!getekend}
                  label={leidend.betaling_50_50 ? 'Facturen maken uit offerte' : 'Factuur maken uit offerte'} />
              )}
              <div style={{ display: 'flex', gap: 6 }}>
                <Link href={`/facturen/nieuw?klus=${klusId}`} className="btn btn-ghost btn-sm" style={{ flex: 1, justifyContent: 'center' }}>
                  <Icon name="receipt" size={14} /> Losse factuur
                </Link>
                <Link href={`/afspraken/nieuw?klus=${klusId}`} className="btn btn-ghost btn-sm" style={{ flex: 1, justifyContent: 'center' }}>
                  <Icon name="check" size={14} /> Werkafspraken
                </Link>
              </div>
            </div>

            {offertes.length > 1 && (
              <details className="mini-meer" style={{ marginTop: 10 }}>
                <summary>Alle offertes ({offertes.length})</summary>
                {offertes.map(o => (
                  <Link key={o.id} href={`/offertes/${o.id}`} className="zk-link" style={{ opacity: o.status === 'vervangen' ? .6 : 1 }}>
                    <span>{offerteNr(o.offertenummer)} <span style={{ color: 'var(--text-soft)', fontSize: '.76rem' }}>{datumKort(o.datum)}</span></span>
                    <StatusBadge status={o.status} />
                  </Link>
                ))}
              </details>
            )}
          </section>

          <OpleveringKaart
            klusId={klusId}
            punten={punten}
            rapporten={JSON.parse(JSON.stringify(rapporten)) as any}
          />

          <section className="zk" aria-label="Tijdlijn">
            <h2 className="zk-kop">Tijdlijn</h2>
            <ul className="pd-tijdlijn">
              {tijdlijn.slice(0, 8).map((t, i) => (
                <li key={i}><span>{datumKort(t.op)}</span> {t.tekst}</li>
              ))}
            </ul>
          </section>

          <KlusActions
            klus={klus}
            statuses={STATUSES}
            statusLabels={STATUS_LABELS}
            klusId={klusId}
            documenten={documenten}
            compact
          />

          <details className="zk zk-meer">
            <summary>Klant &amp; andere projecten</summary>
            <div className="zk-regel"><span>Klant</span><Link href={`/klanten/${klus.klant_id}`}>{klus.klant_naam}</Link></div>
            <div className="zk-regel"><span>Type</span><span>{klus.klant_type || '—'}</span></div>
            {(siblingRows as any[]).map(s => (
              <Link key={s.id} href={`/klussen/${s.id}`} className="zk-link">
                <span>{s.type_werk || `Project #${s.id}`}</span>
                <StatusBadge status={s.status} />
              </Link>
            ))}
            <div style={{ marginTop: 8 }}>
              <ProjectKlantWijzigen klusId={klusId} klantId={klus.klant_id} klanten={JSON.parse(JSON.stringify(klanten))} />
            </div>
          </details>
        </div>
      </div>
    </div>
  )
}
