export const dynamic = 'force-dynamic'
export const revalidate = 0

import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { sql } from '@/lib/db'
import { formatEuro } from '@/lib/utils'
import OpenbarePagina from '@/components/OpenbarePagina'
import { betaalProvider, betaalQrSvg, ibanAanwezig, ibanLeesbaar, BEDRIJF } from '@/lib/betalen'
import { factuurBedragCenten } from '@/lib/tikkie'
import { ensureBetaalpogingen, nietTeBetalen, pogingStatusVoorFactuur, verwerkTerugkeer } from '@/lib/betaalpogingen'
import { formatDatumLang } from '@/lib/tijd'

export const metadata: Metadata = {
  title: { absolute: 'Factuur betalen — Ozvolt Elektrotechniek' },
  robots: { index: false, follow: false },
  manifest: null,
  appleWebApp: null,
  other: { 'apple-mobile-web-app-capable': '' }, // leeg = geen tag (root-layout zet hem voor de CRM-app)
}

// ?fout= komt uit de URL: alleen bekende meldingen tonen (anders kan iemand een link met eigen tekst,
// bv. een ander rekeningnummer, op onze betaalpagina laten verschijnen)
const ALGEMENE_FOUT = 'Online betalen lukt nu even niet. Probeer het later opnieuw of maak het bedrag over.'
const BEKENDE_FOUTEN = [
  ALGEMENE_FOUT,
  'Online betalen lukt nu even niet. Probeer het later opnieuw.',
  'Online betalen via deze link is (nog) niet beschikbaar',
  'De betaling wordt al gestart. Probeer het over een paar seconden opnieuw.',
  'Deze factuur is al betaald',
  'Er is al een betaling ontvangen; deze wordt gecontroleerd',
]

const CSS = `
  .bt-rij { display: flex; justify-content: space-between; gap: 12px; padding: 10px 0; border-bottom: 1px solid #eef2f7; font-size: 15px; }
  .bt-rij span:first-child { color: #5f7390; }
  .bt-bedrag { font-size: 30px; font-weight: 800; letter-spacing: -.02em; margin: 18px 0 4px; }
  .bt-status { display: inline-flex; align-items: center; gap: 6px; border-radius: 999px; padding: 6px 12px; font-size: 13px; font-weight: 700; }
  .bt-open { background: #fff7e6; color: #b45309; border: 1px solid #fde4b0; }
  .bt-betaald { background: #ecfdf3; color: #15803d; border: 1px solid #bbf7d0; }
  .bt-controle { background: #eef3fb; color: #1d4fa3; border: 1px solid #c7d7f1; }
  .bt-knop { display: block; width: 100%; max-width: 380px; margin: 22px 0 6px; border: 0; cursor: pointer;
    background: #cc0066; color: #fff; font: inherit; font-size: 16px; font-weight: 700; padding: 15px 20px; border-radius: 12px;
    box-shadow: 0 4px 14px rgba(204,0,102,.28); }
  .bt-knop:hover { background: #a80054; }
  .bt-sub { font-size: 13px; color: #5f7390; margin: 0 0 8px; }
  .bt-fout { background: #fef2f2; color: #b91c1c; border: 1px solid #fecaca; border-radius: 10px; padding: 10px 14px; font-size: 14px; margin: 16px 0 0; }
  .bt-bank { margin-top: 28px; padding-top: 18px; border-top: 1px solid #e3e9f1; display: flex; gap: 20px; flex-wrap: wrap; align-items: center; }
  .bt-bank h2 { margin-top: 0 !important; }
  .bt-qr svg { width: 150px; height: 150px; display: block; }
  .bt-mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
`

export default async function BetaalPagina({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>
  searchParams: Promise<{ fout?: string; order_id?: string; status?: string; signature?: string }>
}) {
  const { token } = await params
  const q = await searchParams
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) notFound()

  await ensureBetaalpogingen()
  // Terug van de Rabo-betaalpagina: status (met geldige handtekening) direct bij Rabo nagaan
  if (q.order_id) await verwerkTerugkeer(token, q)

  // Alleen gegevens die op de factuur zelf staan: nummer, datum, bedrag
  const f = (await sql`
    SELECT id, factuurnummer, factuurdatum, status, soort, regels, btw_pct, betaling_50_50, is_demo, betalingstermijn
    FROM facturen WHERE betaal_token = ${token}
  `)[0]
  if (!f || f.status === 'concept') notFound()

  const bedrag = factuurBedragCenten(f) / 100
  const betaald = f.status === 'betaald'
  const poging = betaald ? 'geen' : await pogingStatusVoorFactuur(f.id)
  const terugCompleted = !betaald && String(q.status ?? '').toUpperCase() === 'COMPLETED'
  const controle = !betaald && (poging === 'controle' || terugCompleted)
  const reden = betaald ? null : (betaalProvider() === 'rabo' ? nietTeBetalen(f) : 'Online betalen via deze link is (nog) niet beschikbaar')
  const qr = !betaald ? await betaalQrSvg(bedrag, f.factuurnummer).catch(() => null) : null
  const titel = f.soort === 'voorschot' ? 'Voorschotfactuur' : f.soort === 'eind' ? 'Eindfactuur' : 'Factuur'
  const verval = new Date(f.factuurdatum)
  verval.setDate(verval.getDate() + (Number(f.betalingstermijn) || 14))
  const datum = (d: Date) => formatDatumLang(d)
  const foutTekst = typeof q.fout === 'string' && q.fout
    ? (q.fout === reden ? null : BEKENDE_FOUTEN.includes(q.fout) ? q.fout : ALGEMENE_FOUT) // reden staat er al
    : null

  return (
    <OpenbarePagina titel={`${titel} ${f.factuurnummer}`} metVersie={false}>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      {f.is_demo && <p className="bt-sub"><strong>Demo-factuur</strong> — geen echte opdracht.</p>}

      <div className="bt-rij"><span>Factuurnummer</span><strong>{f.factuurnummer}</strong></div>
      <div className="bt-rij"><span>Factuurdatum</span><span>{datum(new Date(f.factuurdatum))}</span></div>
      {!betaald && <div className="bt-rij"><span>Te betalen vóór</span><span>{datum(verval)}</span></div>}

      <div className="bt-bedrag">{formatEuro(bedrag)}</div>
      {betaald ? (
        <span className="bt-status bt-betaald">✓ Betaald</span>
      ) : controle ? (
        <span className="bt-status bt-controle">Betaling wordt gecontroleerd</span>
      ) : (
        <span className="bt-status bt-open">Openstaand</span>
      )}

      {betaald && <p style={{ marginTop: 18 }}>Hartelijk dank, deze factuur is betaald. U hoeft niets meer te doen.</p>}

      {controle && (
        <p style={{ marginTop: 18 }}>
          We hebben uw betaling ontvangen of verwerken deze nog. Ververs deze pagina over een minuut; zodra de betaling
          is bevestigd staat hier &quot;Betaald&quot;. U hoeft niet opnieuw te betalen.
        </p>
      )}

      {!betaald && !controle && !reden && (
        <form method="POST" action={`/api/betalen/${token}`}>
          <button type="submit" className="bt-knop">Betalen met iDEAL | Wero — {formatEuro(bedrag)}</button>
          <p className="bt-sub">U gaat naar de beveiligde betaalpagina van de Rabobank en betaalt met de app van uw eigen bank.</p>
        </form>
      )}
      {!betaald && !controle && reden && <p className="bt-sub" style={{ marginTop: 18 }}>{reden}</p>}

      {foutTekst && !betaald && <div className="bt-fout" role="alert">{foutTekst}</div>}

      {!betaald && ibanAanwezig() && (
        <div className="bt-bank">
          <div style={{ flex: '1 1 260px' }}>
            <h2>Of maak het zelf over</h2>
            <div className="bt-rij"><span>Bedrag</span><strong>{formatEuro(bedrag)}</strong></div>
            <div className="bt-rij"><span>IBAN</span><span className="bt-mono">{ibanLeesbaar()}</span></div>
            <div className="bt-rij"><span>T.n.v.</span><span>{BEDRIJF.naam}</span></div>
            <div className="bt-rij"><span>Omschrijving</span><span className="bt-mono">{f.factuurnummer}</span></div>
          </div>
          {qr && (
            <div className="bt-qr">
              <div dangerouslySetInnerHTML={{ __html: qr }} />
              <p className="bt-sub" style={{ textAlign: 'center', marginTop: 6 }}>Scan met uw bank-app</p>
            </div>
          )}
        </div>
      )}
      <p className="bt-sub" style={{ marginTop: 22 }}>
        Vragen over deze factuur? Zie <a href="/contact">contact</a> en ons <a href="/terugbetaling">terugbetalingsbeleid</a>.
      </p>
    </OpenbarePagina>
  )
}
