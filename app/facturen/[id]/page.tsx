export const dynamic = 'force-dynamic'
export const revalidate = 0

import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { sql } from '@/lib/db'
import { berekenTotalen } from '@/lib/utils'
import StatusBadge from '@/components/StatusBadge'
import Icon from '@/components/Icon'
import FactuurForm from './FactuurForm'
import FactuurActions from './FactuurActions'
import FactuurKoppelen from '@/app/klussen/[id]/FactuurKoppelen'
import { aantalBetaalpogingen, bedragAanpassenGeblokkeerd, bedragAanpassenViaCreditnota, eindfactuurVersturenGeblokkeerd, ensureFactuurKolommen, factuurLabel, factuurLogboek, isGesplitst, offertesVoorFactuur, splitsingControle, standaardOfferte, vullenGeblokkeerd, verwijderenGeblokkeerd, zoekEindfactuur, leesBetaaltermijnen } from '@/lib/facturen'
import type { EindfactuurInfo } from './DefinitiefKnoppen'
import SplitsingHerstellen from './SplitsingHerstellen'
import BedragAanpassen from './BedragAanpassen'
import RegelsUitOfferte from './RegelsUitOfferte'
import { ensureTikkieKolommen, tikkieAan, tikkieGeldig } from '@/lib/tikkie'
import { betaalProvider } from '@/lib/betalen'
import { ensureBetaalpogingen, raboBetaalLink, nietTeBetalen } from '@/lib/betaalpogingen'
import type { RaboInfo } from './FactuurActions'
import { formatDatum, vandaagSleutel, vervalSleutel } from '@/lib/tijd'

export const metadata: Metadata = { title: 'Factuur' }

export default async function FactuurDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const factuurId = parseInt(id)
  if (isNaN(factuurId)) notFound()

  await ensureFactuurKolommen()
  await ensureTikkieKolommen()
  const factuurRows = await sql`
    SELECT f.*, kt.naam AS klant_naam, kt.email AS klant_email, kt.telefoon AS klant_tel,
           ks.type_werk AS klus_type_werk, ks.omschrijving AS klus_omschrijving
    FROM facturen f JOIN klanten kt ON kt.id = f.klant_id
    LEFT JOIN klussen ks ON ks.id = f.klus_id
    WHERE f.id = ${factuurId}`

  if (!factuurRows[0]) notFound()
  const factuur = JSON.parse(JSON.stringify(factuurRows[0]))
  let andereTermijn: { factuurnummer: string; open: boolean } | null = null
  if (factuur.gekoppelde_factuur_id) {
    const g = await sql`SELECT id, factuurnummer, status, moneybird_id, tikkie_betaald_op FROM facturen WHERE id = ${factuur.gekoppelde_factuur_id}`
    factuur.gekoppelde_factuur = g[0] ? { id: g[0].id, factuurnummer: g[0].factuurnummer, status: g[0].status } : null
    if (g[0]) andereTermijn = { factuurnummer: factuurLabel(g[0]), open: !g[0].moneybird_id && g[0].status === 'concept' && !g[0].tikkie_betaald_op }
  }
  // Creditnota: het origineel; gewone factuur: een eventuele creditnota erbij
  const origineel = factuur.gecrediteerd_factuur_id
    ? (await sql`SELECT id, factuurnummer FROM facturen WHERE id = ${factuur.gecrediteerd_factuur_id}`)[0] ?? null : null
  const creditnota = (await sql`SELECT id, factuurnummer FROM facturen WHERE gecrediteerd_factuur_id = ${factuurId} AND soort = 'credit' ORDER BY id LIMIT 1`)[0] ?? null
  factuur.creditnota = creditnota ? { id: creditnota.id, factuurnummer: creditnota.factuurnummer } : null
  const aantalPogingen = await aantalBetaalpogingen(factuurId)
  factuur.heeft_betaalpoging = aantalPogingen > 0
  // Verwijderen alleen bij een nooit verstuurd concept zonder nummer; anders de reden tonen
  factuur.verwijder_blokkade = verwijderenGeblokkeerd(factuurRows[0], aantalPogingen)
  // 50/50 (keuze b): de eindfactuur gaat pas bij oplevering de deur uit ("Eindfactuur versturen")
  let eindfactuur: EindfactuurInfo | null = null
  if (factuur.soort === 'voorschot' || factuur.soort === 'eind') {
    const eind = await zoekEindfactuur(factuurId)
    if (eind) {
      const voorschot = eind.gekoppelde_factuur_id
        ? (await sql`SELECT id, status FROM facturen WHERE id = ${eind.gekoppelde_factuur_id}`)[0] ?? null : null
      const termijnen = await leesBetaaltermijnen()
      eindfactuur = {
        eindId: eind.id,
        label: factuurLabel(eind),
        concept: eind.status === 'concept',
        blokkade: eindfactuurVersturenGeblokkeerd(eind, voorschot),
        termijnDagen: termijnen.eind,
        heeftEmail: !!factuur.klant_email,
      }
    }
  }
  const logboek = JSON.parse(JSON.stringify(await factuurLogboek(factuurId)))
  // Definitief (nummer + niet meer concept), creditnota of vervallen: regels, btw en datum liggen vast,
  // ook als de Moneybird-sync mislukte
  const regelsVast = factuur.soort === 'credit' || factuur.status === 'vervallen'
    || (factuur.status !== 'concept' && !!factuur.factuurnummer)

  const totalen = berekenTotalen(factuur.regels ?? [], 0, factuur.btw_pct)
  // Losse factuur (van vóór "project is leidend"): koppelen aan een project van deze klant
  const projectKeuzes = factuur.klus_id ? [] : JSON.parse(JSON.stringify(
    await sql`SELECT id, type_werk, omschrijving, status FROM klussen WHERE klant_id = ${factuur.klant_id} ORDER BY aangemaakt_op DESC`))
  // Conceptfactuur (niet in Moneybird, niet betaald, niet gesplitst): regels uit een offerte van het project
  // (niet als hij al uit een offerte gevuld is)
  const heeftRegels = Array.isArray(factuur.regels) && factuur.regels.length > 0
  const offertes = factuur.klus_id && !vullenGeblokkeerd(factuur) && !(factuur.offerte_id && heeftRegels)
    ? await offertesVoorFactuur(factuur.klus_id) : []
  // Voorschot-/eindfactuur: klopt het voorschot nog met de helft en met de aftrek op de eindfactuur?
  const splitsing = await splitsingControle(factuurId)
  const tikkie = { aan: tikkieAan(), geldig: tikkieGeldig(factuur) }
  let rabo: RaboInfo | null = null
  if (betaalProvider() === 'rabo') {
    await ensureBetaalpogingen()
    const pogingen = await sql`
      SELECT id, merchant_order_id, bedrag_centen, status, aangemaakt_op, afgerond_op, fout
      FROM betaalpogingen WHERE factuur_id = ${factuurId} ORDER BY id DESC LIMIT 8
    `
    rabo = {
      link: await raboBetaalLink(factuur).catch(() => null),
      reden: nietTeBetalen(factuur),
      pogingen: JSON.parse(JSON.stringify(pogingen)),
    }
  }
  // Kalenderrekenen in Nederlandse dagen (zelfde regel als het dashboard: te laat vanaf de dag ná de vervaldatum)
  const verval = vervalSleutel(factuur.factuurdatum, factuur.betalingstermijn ?? 14)
  const teLaat = factuur.status === 'verstuurd' && verval < vandaagSleutel()
  const mbConfigured = !!(process.env.MONEYBIRD_API_TOKEN && process.env.MONEYBIRD_ADMIN_ID)

  return (
    <div>
      <header className="doc-kop">
        <div style={{ minWidth: 0 }}>
          <Link href="/facturen" className="doc-terug"><Icon name="arrow-left" size={14} /> Facturen</Link>
          <h1 className="doc-titel">
            {factuur.soort === 'credit' ? 'Creditnota' : 'Factuur'} {factuurLabel(factuur)}
            <StatusBadge status={teLaat ? 'te_laat' : factuur.status} />
            {factuur.soort === 'voorschot' && <span className="vd-chip chip-blauw">Voorschot 50%</span>}
            {factuur.soort === 'eind' && <span className="vd-chip chip-blauw">Eindfactuur</span>}
            {factuur.soort === 'credit' && <span className="vd-chip chip-amber">Creditnota</span>}
            {creditnota && <span className="vd-chip chip-amber">Gecrediteerd</span>}
          </h1>
          <div className="doc-sub">
            <Link href={`/klanten/${factuur.klant_id}`}>{factuur.klant_naam}</Link>
            {factuur.klus_id && <> · <Link href={`/klussen/${factuur.klus_id}`}>{factuur.klus_type_werk || `Project #${factuur.klus_id}`}</Link></>}
            {factuur.offerte_id && <> · <Link href={`/offertes/${factuur.offerte_id}`}>uit offerte</Link></>}
            {' · '}{formatDatum(factuur.factuurdatum)}
          </div>
        </div>
        <div className="doc-kop-acties">
          <Link href={`/api/facturen/${factuurId}/pdf`} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm">
            <Icon name="download" size={16} />
            PDF
          </Link>
        </div>
      </header>

      {factuur.status === 'vervallen' && (
        <div className="alert alert-warn">
          <strong>Vervallen.</strong> {factuur.vervallen_reden ? `Reden: ${factuur.vervallen_reden}. ` : ''}
          Het nummer blijft bestaan; de factuur telt niet mee in de omzet en gaat niet naar Moneybird.
        </div>
      )}
      {origineel && (
        <div className="alert alert-warn">
          Creditnota bij factuur <Link href={`/facturen/${origineel.id}`}><strong>{origineel.factuurnummer}</strong></Link>.
          {factuur.status === 'terug_te_betalen' && ' Die factuur was al betaald: betaal het bedrag terug aan de klant en klik daarna op “Terugbetaald”.'}
        </div>
      )}
      {creditnota && (
        <div className="alert alert-warn">
          Deze factuur is gecrediteerd met creditnota <Link href={`/facturen/${creditnota.id}`}><strong>{factuurLabel(creditnota)}</strong></Link>.
        </div>
      )}

      {!factuur.klus_id && (
        <FactuurKoppelen factuurId={factuurId} klantId={factuur.klant_id} klantNaam={factuur.klant_naam} projecten={projectKeuzes} />
      )}

      {offertes.length > 0 && (
        <RegelsUitOfferte factuurId={factuurId} offertes={offertes} standaardId={standaardOfferte(offertes)?.id ?? null} heeftRegels={heeftRegels} />
      )}

      {splitsing?.afwijkend && <SplitsingHerstellen factuurId={factuurId} controle={splitsing} />}

      {/* Meer-/minderwerk na de splitsing: bedrag van deze (nog open) termijn aanpassen */}
      {isGesplitst(factuur) && (
        <BedragAanpassen
          key={`bedrag-${factuur.bijgewerkt_op ?? ''}`}
          factuurId={factuurId}
          factuur={{ factuurnummer: factuur.factuurnummer, soort: factuur.soort, regels: factuur.regels, btw_pct: factuur.btw_pct }}
          blokkade={creditnota ? 'deze factuur is al gecrediteerd' : bedragAanpassenGeblokkeerd(factuur)}
          viaCreditnota={bedragAanpassenViaCreditnota(factuur)}
          andere={andereTermijn}
        />
      )}

      <div className="doc-grid">
        {/* key: na splitsen/terugdraaien/herstellen het formulier opnieuw opbouwen, zodat het nooit oude regels terugschrijft */}
        <FactuurForm key={`${factuur.soort}-${factuur.gekoppelde_factuur_id ?? 0}-${factuur.bijgewerkt_op ?? ''}`} factuur={factuur} factuurId={factuurId} vast={regelsVast} />
        <FactuurActions factuur={factuur} factuurId={factuurId} totalen={totalen} mbConfigured={mbConfigured} tikkie={tikkie} rabo={rabo} eindfactuur={eindfactuur} />
      </div>

      {logboek.length > 0 && (
        <details className="zk zk-meer" style={{ marginTop: 12 }}>
          <summary>Logboek</summary>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Tijdstip</th><th>Actie</th><th>Oud → nieuw</th><th>Reden</th></tr></thead>
              <tbody>
                {logboek.map((l: any) => (
                  <tr key={l.id}>
                    <td className="mono" style={{ fontSize: '.74rem', whiteSpace: 'nowrap' }}>{new Date(l.tijdstip).toLocaleString('nl-NL', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Amsterdam' })}</td>
                    <td style={{ fontSize: '.8rem', fontWeight: 600 }}>{l.actie.replace(/_/g, ' ')}</td>
                    <td style={{ fontSize: '.78rem' }}>{[l.oud, l.nieuw].filter(Boolean).join(' → ') || '—'}</td>
                    <td style={{ fontSize: '.78rem', color: 'var(--text-soft)' }}>{l.reden ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  )
}
