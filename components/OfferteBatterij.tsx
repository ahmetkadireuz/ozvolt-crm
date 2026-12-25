import type { ReactNode } from 'react'
import { formatEuro } from '@/lib/utils'
import { BATTERIJ_INBEGREPEN, BatterijStappen, Hoofdstuk, Punt } from '@/components/OfferteDelen'
import {
  fmtGetal, fmtKwh, fmtPrijsKwh, getal, productNaam,
  type BatterijConfig, type Foto, type PubliekProduct, type Rekenvoorbeeld, type Systeem,
} from '@/lib/thuisbatterij'

// Hoofdstukken van een volledig uitgewerkte thuisbatterij-offerte (offertes.batterij ingevuld).
// Alles wat leeg is, valt weg: geen puntjes, geen streepjes, geen tips voor de beheerder.
// Bedragen voor opbrengst, btw-teruggaaf en terugverdientijd staan altijd als indicatief.

const INK = '#1C2A44'
const DEEP = '#0F1828'
const STEEL = '#52708E'
const SKY = '#9DB8D3'
const ACCENT = '#3E8EDE'
const ACCENT_DONKER = '#2A6FB5'
const ACCENT_LICHT = '#8EC1F0'
const MIST = '#F4F6F9'
const LINE = '#E3E8EE'

export const OD_BATTERIJ_CSS = `
          /* Omslag met foto en navy overlay */
          .od-cover-foto { position: relative; isolation: isolate; background: ${DEEP}; }
          .od-cover-beeld { position: absolute; inset: 0; z-index: -2; width: 100%; height: 100%; object-fit: cover; }
          .od-cover-foto::before { content: ''; position: absolute; inset: 0; z-index: -1;
            background: linear-gradient(180deg, rgba(15,24,40,.78) 0%, rgba(15,24,40,.62) 40%, rgba(15,24,40,.92) 100%),
                        linear-gradient(90deg, rgba(15,24,40,.7) 0%, rgba(15,24,40,.15) 75%); }

          /* Omslag met vrijstaande productrender (transparante achtergrond) naast de tekst */
          /* Omslag met render: rustige, strakke onderrand; alleen een zachte gloed achter het product */
          .od-cover-render { position: relative; overflow: hidden; isolation: isolate;
            background-image: radial-gradient(ellipse 60% 70% at 78% 62%, rgba(62,142,222,.16) 0%, rgba(62,142,222,.06) 45%, rgba(62,142,222,0) 75%),
                              linear-gradient(135deg, #0F1828 0%, #16233B 55%, #1D3557 120%); }
          .od-cover-grid { display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr); column-gap: 40px; }
          /* De tekstkolom doet niet mee als blok: zo lopen de kerncijfers onder de foto door over de volle breedte */
          .od-cover-grid > div:first-child { display: contents; }
          .od-cover-grid > div:first-child > * { grid-column: 1; }
          .od-cover-grid > div:first-child > .od-stats { grid-column: 1 / -1; }
          .od-cover-product { grid-column: 2; grid-row: 1 / span 5; position: relative; display: flex; justify-content: center; align-items: flex-end; }
          /* Zachte vloerschaduw onder het product in plaats van een vlek achter het product */
          .od-cover-product::before { content: ''; position: absolute; left: 50%; bottom: -6px; width: 92%; height: 34px; transform: translateX(-50%); z-index: 0;
            background: radial-gradient(closest-side, rgba(0,0,0,.42), rgba(0,0,0,.18) 55%, rgba(0,0,0,0)); filter: blur(4px); }
          .od-cover-product img { position: relative; z-index: 1; display: block; width: auto; height: auto; max-width: 100%; max-height: 470px; object-fit: contain;
            filter: drop-shadow(0 18px 28px rgba(5,10,20,.35)); }
          @media (max-width: 860px) {
            .od-cover-grid { grid-template-columns: 1fr; }
            .od-cover-grid > div:first-child > .od-stats { grid-column: 1; }
            .od-cover-product { grid-column: 1; grid-row: auto; order: -1; margin: -32px 0 12px; }
            .od-cover-product img { max-height: 300px; }
          }

          /* Sleutel-waardetabel */
          .od-tabel { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid ${LINE}; border-radius: 20px; overflow: hidden; border-spacing: 0; }
          .od-tabel caption { text-align: left; caption-side: top; color: ${ACCENT_DONKER}; font-size: 11px; padding: 0 0 12px; }
          .od-tabel th, .od-tabel td { text-align: left; vertical-align: top; padding: 14px 22px; border-bottom: 1px solid ${LINE}; font-size: 15px; }
          .od-tabel tr:last-child th, .od-tabel tr:last-child td { border-bottom: none; }
          .od-tabel th { width: 42%; font-weight: 500; color: ${STEEL}; }
          .od-tabel td { color: ${INK}; font-weight: 500; font-variant-numeric: tabular-nums; }
          .od-tabel td small { display: block; font-size: 13px; font-weight: 400; color: ${STEEL}; }
          .od-tabel-wrap { border-radius: 20px; overflow: hidden; border: 1px solid ${LINE}; background: #fff; }
          .od-tabel-wrap .od-tabel { border: none; border-radius: 0; }
          .od-ind { display: inline-block; margin-left: 6px; font-size: 10px; letter-spacing: .12em; text-transform: uppercase; font-weight: 600; color: ${ACCENT_DONKER}; background: #EAF2FC; border-radius: 999px; padding: 2px 8px; vertical-align: 2px; }

          /* Ons advies */
          .od-advies { position: relative; background: ${INK}; color: #fff; border-radius: 22px; padding: 28px 30px 30px 34px; overflow: hidden; }
          .od-advies::before { content: ''; position: absolute; left: 0; top: 24px; bottom: 24px; width: 5px; border-radius: 0 4px 4px 0; background: ${ACCENT}; }
          .od-advies-kop { color: ${ACCENT_LICHT}; font-size: 11px; }
          .od-advies p { margin-top: 12px; font-size: 17px; line-height: 1.65; color: rgba(255,255,255,.88); white-space: pre-line; }
          .od-situatie { display: grid; grid-template-columns: 1.1fr 1fr; gap: 28px; align-items: start; }

          /* Foto's */
          .od-fotos { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
          .od-fotos figure { margin: 0; }
          .od-fotos img { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: cover; border-radius: 18px; background: ${MIST}; }
          .od-fotos figcaption { margin-top: 8px; font-size: 13px; color: ${STEEL}; }

          /* Daggrafiek */
          .od-grafiek { background: #fff; border: 1px solid ${LINE}; border-radius: 22px; padding: 22px 22px 16px; }
          .od-grafiek-kop { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; flex-wrap: wrap; margin-bottom: 10px; }
          .od-grafiek-titel { font-size: 18px; font-weight: 600; color: ${INK}; }
          .od-grafiek svg { display: block; width: 100%; height: auto; }
          .od-legenda { display: flex; flex-wrap: wrap; gap: 8px 20px; margin-top: 10px; font-size: 13px; color: ${STEEL}; list-style: none; }
          .od-legenda li { display: inline-flex; align-items: center; gap: 8px; }
          .od-legenda i { display: inline-block; width: 18px; height: 10px; border-radius: 3px; }

          /* Rekenblokken */
          .od-reken { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
          .od-reken-blok { background: #fff; border: 1px solid ${LINE}; border-radius: 20px; padding: 22px 24px; }
          .od-reken-kop { color: ${ACCENT_DONKER}; font-size: 11px; }
          .od-reken-titel { margin-top: 6px; font-size: 20px; font-weight: 600; color: ${INK}; letter-spacing: -.01em; }
          .od-reken-rij { display: flex; justify-content: space-between; gap: 12px; padding: 9px 0; border-bottom: 1px solid ${LINE}; font-size: 15px; color: ${STEEL}; font-variant-numeric: tabular-nums; }
          .od-reken-rij b { color: ${INK}; font-weight: 600; white-space: nowrap; }
          .od-reken-rij:last-child { border-bottom: none; padding-bottom: 0; }
          .od-reken-som { border-top: 2px solid ${INK}; border-bottom: none !important; margin-top: 4px; padding-top: 12px; color: ${INK}; font-weight: 600; }
          .od-uitkomst { margin-top: 16px; background: ${INK}; color: #fff; border-radius: 22px; padding: 24px 28px; display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
          .od-uitkomst dt { color: ${SKY}; font-size: 11px; }
          .od-uitkomst dd { margin-top: 6px; font-size: 34px; font-weight: 600; letter-spacing: -.03em; line-height: 1; font-variant-numeric: tabular-nums; }
          .od-uitkomst dd small { font-size: 14px; font-weight: 400; letter-spacing: 0; color: ${SKY}; margin-left: 6px; }
          .od-formule { margin-top: 14px; font-size: 14px; line-height: 1.6; color: ${STEEL}; }
          .od-formule b { color: ${INK}; font-weight: 600; font-variant-numeric: tabular-nums; }

          /* Kenmerken */
          .od-kenmerken { list-style: none; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
          .od-kenmerk { background: #fff; border: 1px solid ${LINE}; border-radius: 20px; padding: 22px 24px; }
          .od-kenmerk-waarde { font-size: 30px; font-weight: 600; letter-spacing: -.03em; color: ${INK}; line-height: 1.05; font-variant-numeric: tabular-nums; }
          .od-kenmerk-waarde span { color: ${ACCENT_DONKER}; }
          .od-kenmerk-tekst { margin-top: 8px; font-size: 15px; color: ${STEEL}; line-height: 1.5; }

          /* Systeem: tabel + productfoto */
          .od-sys { display: grid; grid-template-columns: 1fr 1fr; gap: 28px; align-items: center; }
          .od-sys-enkel { grid-template-columns: 1fr; }
          .od-product { margin: 0; background: linear-gradient(180deg, #fff 0%, ${MIST} 100%); border: 1px solid ${LINE}; border-radius: 24px; padding: 28px; display: flex; align-items: center; justify-content: center; }
          .od-product img { display: block; width: 100%; height: auto; max-height: 520px; object-fit: contain; }
          .od-tabellen { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; align-items: start; }
          .od-tabellen > div { display: grid; gap: 20px; }

          /* Lichte kerncijfers (specificaties, noodstroom) */
          .od-cijfers { display: grid; grid-template-columns: repeat(var(--od-n, 4), minmax(0, 1fr)); background: #fff; border: 1px solid ${LINE}; border-radius: 20px; overflow: hidden; }
          .od-cijfer { padding: 20px 22px; display: flex; flex-direction: column-reverse; }
          .od-cijfer + .od-cijfer { border-left: 1px solid ${LINE}; }
          .od-cijfer dt { margin-top: 8px; color: ${STEEL}; font-size: 11px; }
          .od-cijfer dd { font-size: 30px; font-weight: 600; letter-spacing: -.03em; line-height: 1; color: ${INK}; white-space: nowrap; font-variant-numeric: tabular-nums; }
          .od-cijfer dd span { font-size: 16px; color: ${STEEL}; font-weight: 500; margin-left: 3px; letter-spacing: 0; }
          .od-spec-kop { display: grid; grid-template-columns: 220px 1fr; gap: 24px; align-items: center; }
          .od-spec-kop .od-product { padding: 16px; border-radius: 20px; }
          .od-spec-kop .od-product img { max-height: 200px; }
          .od-bron { margin-top: 16px; font-size: 13px; color: ${STEEL}; }

          /* Noodstroom */
          .od-ns-status { display: flex; gap: 14px; align-items: flex-start; border-radius: 20px; padding: 20px 24px; font-size: 16px; }
          .od-ns-status.in { background: #EAF2FC; color: ${INK}; }
          .od-ns-status.optie { background: #fff; border: 1px dashed ${STEEL}; color: ${INK}; }
          .od-ns-status strong { font-weight: 600; }
          .od-ns-status .od-klein { margin-top: 4px; }

          /* Investering: btw-teruggaaf en netto */
          .od-netto { margin-top: 10px; }
          .od-netto .od-tot-row { border-bottom: 1px solid ${LINE}; }
          .od-netto-final { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; padding: 16px 22px; margin-top: 10px; border: 2px solid ${INK}; border-radius: 18px; }
          .od-netto-final .od-l { font-size: 11px; color: ${STEEL}; }
          .od-netto-final .od-v { font-size: 26px; font-weight: 600; letter-spacing: -.03em; line-height: 1; color: ${INK}; font-variant-numeric: tabular-nums; }

          /* Btw-uitleg */
          .od-btw { background: #fff; border: 1px solid ${LINE}; border-radius: 20px; padding: 24px 26px; }
          .od-btw p { font-size: 15px; line-height: 1.65; color: ${STEEL}; }
          .od-btw p + p { margin-top: 10px; }
          .od-btw strong { color: ${INK}; font-weight: 600; }
          .od-niet li .od-vink { background: ${MIST}; color: ${STEEL}; border: 1px solid ${LINE}; }

          @media (max-width: 900px) {
            .od-situatie, .od-sys, .od-tabellen, .od-reken { grid-template-columns: 1fr; }
            .od-kenmerken { grid-template-columns: 1fr; gap: 12px; }
          }
          @media (max-width: 600px) {
            .od-tabel th, .od-tabel td { padding: 12px 16px; font-size: 14px; }
            .od-tabel th { width: 44%; }
            .od-advies { padding: 22px 22px 24px 26px; }
            .od-advies p { font-size: 16px; }
            .od-fotos { grid-template-columns: 1fr; }
            .od-grafiek { padding: 16px 12px 12px; border-radius: 18px; }
            .od-grafiek-kop { padding: 0 6px; }
            .od-grafiek-schuif { overflow-x: auto; -webkit-overflow-scrolling: touch; }
            .od-grafiek-schuif svg { min-width: 540px; }
            .od-legenda { padding: 0 6px; }
            .od-reken-blok { padding: 18px 20px; }
            .od-uitkomst { grid-template-columns: 1fr; gap: 16px; padding: 22px; }
            .od-uitkomst dd { font-size: 30px; }
            .od-kenmerk { padding: 18px 20px; }
            .od-kenmerk-waarde { font-size: 26px; }
            .od-product { padding: 18px; }
            .od-cijfers { grid-template-columns: 1fr 1fr; }
            .od-cijfer { padding: 16px 18px; }
            .od-cijfer + .od-cijfer { border-left: none; }
            .od-cijfer:nth-child(even) { border-left: 1px solid ${LINE}; }
            .od-cijfer:nth-child(n+3) { border-top: 1px solid ${LINE}; }
            .od-cijfer dd { font-size: 24px; }
            .od-spec-kop { grid-template-columns: 1fr; }
            .od-spec-kop .od-product img { max-height: 220px; }
            .od-netto-final { padding: 14px 18px; }
          }

          @media print {
            /* Elk hoofdstuk op een eigen A4-pagina; contact en voet blijven bij elkaar */
            .od-batterij .od-hfd { break-before: page; page-break-before: always; margin-top: 0; }
            .od-batterij .od-hfd-slot .od-hfd { break-before: auto; page-break-before: auto; margin-top: 12mm; }
            .od-cover-foto::before { background: rgba(15,24,40,.78); }
            .od-cover-grid { grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr); }
            .od-cover-grid > div:first-child > .od-stats { grid-column: 1 / -1; }
            .od-cover-product { grid-column: 2; grid-row: 1 / span 5; order: 0; margin: 0; }
            .od-cover-product img { max-height: 110mm; }
            .od-tabel tr, .od-reken-blok, .od-uitkomst, .od-kenmerk, .od-advies, .od-grafiek, .od-product, .od-cijfers, .od-fotos figure, .od-btw, .od-ns-status, .od-netto-final { break-inside: avoid; page-break-inside: avoid; }
            .od-situatie, .od-sys, .od-reken { grid-template-columns: 1fr 1fr; }
            .od-tabellen { grid-template-columns: 1fr 1fr; }
            .od-kenmerken { grid-template-columns: repeat(3, minmax(0, 1fr)); }
            .od-product img { max-height: 90mm; }
            .od-spec-kop .od-product img { max-height: 45mm; }
            .od-uitkomst dd, .od-kenmerk-waarde, .od-cijfer dd { font-size: 18pt; }
          }
`

/* ---------- Hulpjes ---------- */

const kw = (n: number) => `${fmtGetal(n, 1)} kW`
const jaren = (n: number) => `${fmtGetal(n, 1)} jaar`
export const metEenheid = (v: string | undefined, eenheid?: string) => {
  if (!v) return null
  return eenheid && !v.toLowerCase().includes(eenheid.toLowerCase()) ? `${v} ${eenheid}` : v
}
const euroRond = (n: number) => formatEuro(Math.round(n)).replace(/,00$/, '')

export type Rij = [string, ReactNode]
export const rijen = (r: (Rij | null | false | undefined | '' | 0)[]) => r.filter((x): x is Rij => !!x && x[1] !== null && x[1] !== '' && x[1] !== undefined)

export function Tabel({ titel, rijen: rs }: { titel?: string; rijen: Rij[] }) {
  if (rs.length === 0) return null
  return (
    <div>
      {titel && <h3 className="od-mono od-sub" style={{ marginTop: 0 }}>{titel}</h3>}
      <div className="od-tabel-wrap">
        <table className="od-tabel">
          <tbody>
            {rs.map(([k, v]) => <tr key={k}><th scope="row">{k}</th><td>{v}</td></tr>)}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function Indicatief() { return <span className="od-ind">indicatief</span> }

export function ProductFoto({ p, className }: { p: PubliekProduct | null; className?: string }) {
  if (!p?.foto_url) return null
  return (
    <figure className={`od-product${className ? ` ${className}` : ''}`}>
      <img src={p.foto_url} alt={p.foto_alt || productNaam(p)} loading="lazy" decoding="async" />
    </figure>
  )
}

/** Korte omschrijving van het systeem, bv. "AlphaESS SMILE-G3-T10 met 3 × 9,3 kWh". */
export function systeemTekst(s: Systeem): string {
  const omv = s.omvormer ? productNaam(s.omvormer) : ''
  const mod = s.module && s.kwhPerModule ? `${s.modules} × ${fmtKwh(s.kwhPerModule)}` : s.module ? productNaam(s.module) : ''
  if (omv && mod) return `${omv} met ${mod}`
  return omv || (s.module ? `${productNaam(s.module)}${s.kwhPerModule && s.modules > 1 ? `, ${s.modules} × ${fmtKwh(s.kwhPerModule)}` : ''}` : '')
}

export function noodstroomLabel(c: BatterijConfig) {
  return c.noodstroom.stand === 'inbegrepen' ? 'Inbegrepen' : c.noodstroom.stand === 'optie' ? 'Optie' : null
}

/** Foto voor de omslag: eigen foto van de offerte, anders de standaardfoto, anders geen. */
export function omslagFoto(c: BatterijConfig | null): Foto | null {
  return c?.omslag_foto ?? c?.standaard_omslag ?? null
}

/* ---------- 1. Uw situatie en advies ---------- */

export function HfdSituatie({ nr, c, s, uitgangspunten }: {
  nr: number; c: BatterijConfig; s: Systeem; uitgangspunten: ReactNode
}) {
  const sysTekst = systeemTekst(s)
  const tabel = rijen([
    c.aanvraag && ['Aanvraag', c.aanvraag],
    sysTekst && ['Systeem', <>{sysTekst}{s.totaalKwh && s.modules > 1 ? <small>Samen {fmtKwh(s.totaalKwh)} opslag</small> : null}</>],
    (c.aansluiting || s.fasen) && ['Aansluiting', c.aansluiting || s.fasen],
    c.jaarverbruik_kwh !== null && ['Jaarverbruik', `${fmtGetal(c.jaarverbruik_kwh, 0)} kWh per jaar`],
    c.zonnepanelen !== null && ['Zonnepanelen', `${c.zonnepanelen} ${c.zonnepanelen === 1 ? 'paneel' : 'panelen'}`],
  ])
  const fotos = c.schouw_fotos
  return (
    <Hoofdstuk nr={nr} boven="Uw situatie en advies" titel="Uw situatie," accent="ons advies."
      intro="Wat wij van uw woning weten en welk systeem wij daarom voorstellen.">
      <div className={c.advies && tabel.length > 0 ? 'od-situatie' : undefined}>
        {tabel.length > 0 && <Tabel rijen={tabel} />}
        {c.advies && (
          <div className="od-advies" style={tabel.length === 0 ? { maxWidth: 720 } : undefined}>
            <div className="od-mono od-advies-kop">Ons advies</div>
            <p>{c.advies}</p>
          </div>
        )}
      </div>
      {fotos.length > 0 && (
        <>
          <h3 className="od-mono od-sub">Uit de schouw</h3>
          <div className="od-fotos">
            {fotos.map(f => (
              <figure key={f.url}>
                <img src={f.url} alt={f.alt || f.bijschrift || 'Foto uit de schouw'} loading="lazy" decoding="async" />
                {f.bijschrift && <figcaption>{f.bijschrift}</figcaption>}
              </figure>
            ))}
          </div>
        </>
      )}
      {uitgangspunten && (
        <>
          <h3 className="od-mono od-sub">Uitgangspunten</h3>
          {uitgangspunten}
        </>
      )}
    </Hoofdstuk>
  )
}

/* ---------- 2. Slim verdienen ---------- */

/** Catmull-Rom door de punten, als vloeiend SVG-pad. */
function vloeiendPad(p: [number, number][]) {
  let d = `M${p[0][0].toFixed(1)},${p[0][1].toFixed(1)}`
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[i - 1] ?? p[i], p1 = p[i], p2 = p[i + 1], p3 = p[i + 2] ?? p2
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6]
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`
  }
  return d
}

/**
 * Eigen getekende daggrafiek: een illustratief prijsverloop over 24 uur door de prijzen uit het
 * rekenvoorbeeld (goedkoop 's nachts en rond het middaguur, duur in de ochtend- en avondpiek),
 * met de laad- en levermomenten en de laadstand van de batterij.
 */
function DagGrafiek({ rv }: { rv: Rekenvoorbeeld }) {
  const [b1, b2] = rv.blokken
  const l1 = (b1 ?? b2)!.laad, v1 = (b1 ?? b2)!.lever
  const l2 = (b2 ?? b1)!.laad, v2 = (b2 ?? b1)!.lever
  const W = 640, H = 270, x0 = 46, x1 = 626, y0 = 18, y1 = 222
  const max = Math.max(0.1, Math.ceil((Math.max(v1, v2) * 1.08) * 10) / 10)
  const min = Math.min(0, Math.floor(Math.min(l1, l2) * 10) / 10)
  const X = (u: number) => x0 + (u / 24) * (x1 - x0)
  const top = y0 + 40 // ruimte voor de labels LADEN/LEVEREN
  const Y = (p: number) => y1 - ((p - min) / (max - min)) * (y1 - top)
  const rand = (l1 + v2) / 2
  const prijsPunten: [number, number][] = ([
    [0, rand], [3.5, l1], [8, v1], [10.5, (v1 + l2) / 2], [13.5, l2], [16.5, (l2 + v2) / 2], [19.5, v2], [22, (v2 + rand) / 2], [24, rand],
  ] as [number, number][]).map(([u, p]) => [X(u), Y(p)])
  // Laadstand (0–100%) als lijn: vol na het laden, leeg na het leveren
  const soc: [number, number][] = ([
    [0, 0.08], [1.5, 0.08], [5, 0.95], [7, 0.95], [9.5, 0.12], [11, 0.12], [15, 0.95], [18, 0.95], [21, 0.08], [24, 0.08],
  ] as [number, number][]).map(([u, f]) => [X(u), y1 - f * (y1 - top)])
  const banden = [
    { van: 1.5, tot: 5, soort: 'laden' }, { van: 7, tot: 9.5, soort: 'leveren' },
    { van: 11, tot: 15, soort: 'laden' }, { van: 18, tot: 21, soort: 'leveren' },
  ]
  const stappen: number[] = []
  for (let p = min; p <= max + 1e-9; p += max - min > 0.5 ? 0.2 : 0.1) stappen.push(Math.round(p * 100) / 100)
  return (
    <figure className="od-grafiek">
      <div className="od-grafiek-kop">
        <figcaption className="od-grafiek-titel">Een dag met een dynamisch contract</figcaption>
        <span className="od-mono" style={{ color: STEEL, fontSize: 11 }}>Illustratie</span>
      </div>
      <div className="od-grafiek-schuif">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Illustratie van de stroomprijs over een dag. De batterij laadt rond ${fmtPrijsKwh(l1)} per kWh in de nacht en rond ${fmtPrijsKwh(l2)} rond het middaguur, en levert rond ${fmtPrijsKwh(v1)} in de ochtendpiek en ${fmtPrijsKwh(v2)} in de avondpiek.`}>
        {banden.map((b, i) => (
          <g key={i}>
            <rect x={X(b.van)} y={y0} width={X(b.tot) - X(b.van)} height={y1 - y0} rx={6}
              fill={b.soort === 'laden' ? '#EAF2FC' : '#E9EDF3'} />
            <text x={(X(b.van) + X(b.tot)) / 2} y={y0 + 14} textAnchor="middle" fontSize="10" fontWeight="600" letterSpacing="1.4"
              fill={b.soort === 'laden' ? ACCENT_DONKER : INK}>{b.soort === 'laden' ? 'LADEN' : 'LEVEREN'}</text>
          </g>
        ))}
        {stappen.map(p => (
          <g key={p}>
            <line x1={x0} x2={x1} y1={Y(p)} y2={Y(p)} stroke={LINE} strokeWidth={1} />
            <text x={x0 - 8} y={Y(p) + 4} textAnchor="end" fontSize="12" fill={STEEL}>{p.toLocaleString('nl-NL', { minimumFractionDigits: 2 })}</text>
          </g>
        ))}
        {[0, 6, 12, 18, 24].map(u => (
          <text key={u} x={X(u)} y={y1 + 20} textAnchor="middle" fontSize="12" fill={STEEL}>{String(u).padStart(2, '0')}:00</text>
        ))}
        <text x={x0 - 8} y={y1 + 40} textAnchor="start" fontSize="10" fill={STEEL}>€ per kWh</text>
        <path d={vloeiendPad(soc)} fill="none" stroke={SKY} strokeWidth={2} strokeDasharray="5 5" />
        <path d={`${vloeiendPad(prijsPunten)} L${x1},${y1} L${x0},${y1} Z`} fill={ACCENT} opacity={0.08} />
        <path d={vloeiendPad(prijsPunten)} fill="none" stroke={INK} strokeWidth={3} strokeLinecap="round" />
        {([[3.5, l1, 'laden'], [8, v1, 'leveren'], [13.5, l2, 'laden'], [19.5, v2, 'leveren']] as [number, number, string][]).map(([u, p, s]) => (
          <g key={u}>
            <circle cx={X(u)} cy={Y(p)} r={5.5} fill="#fff" stroke={s === 'laden' ? ACCENT : INK} strokeWidth={3} />
            <text x={X(u)} y={s === 'laden' ? Y(p) + 22 : Y(p) - 12} textAnchor="middle" fontSize="12" fontWeight="600" fill={s === 'laden' ? ACCENT_DONKER : INK}>
              {fmtPrijsKwh(p)}
            </text>
          </g>
        ))}
      </svg>
      </div>
      <ul className="od-legenda">
        <li><i style={{ background: INK, height: 3 }} />Stroomprijs</li>
        <li><i style={{ background: '#EAF2FC', border: `1px solid ${ACCENT_LICHT}` }} />Laden (goedkoop)</li>
        <li><i style={{ background: '#E9EDF3', border: `1px solid ${SKY}` }} />Leveren (duur)</li>
        <li><i style={{ background: `repeating-linear-gradient(90deg, ${SKY} 0 5px, transparent 5px 9px)`, height: 2 }} />Laadstand batterij</li>
      </ul>
    </figure>
  )
}

/**
 * Eigen getekende daggrafiek voor "eigen zonnestroom": zonne-opwek en verbruik over 24 uur
 * (illustratief, zonder eenheden), met het overschot dat de batterij opslaat en het
 * avond- en nachtverbruik dat de batterij levert.
 */
function ZonGrafiek() {
  const W = 640, H = 250, x0 = 20, x1 = 620, y0 = 18, y1 = 210
  const X = (u: number) => x0 + (u / 24) * (x1 - x0)
  const top = y0 + 34
  const Y = (f: number) => y1 - f * (y1 - top)
  const zonF = (u: number) => (u <= 6 || u >= 20 ? 0 : Math.pow(Math.sin(((u - 6) / 14) * Math.PI), 1.6))
  const verbruikF = (u: number) =>
    0.16 + 0.22 * Math.exp(-Math.pow((u - 7.5) / 1.3, 2)) + 0.45 * Math.exp(-Math.pow((u - 19) / 2.2, 2))
  const uren = Array.from({ length: 97 }, (_, i) => i / 4)
  const zon = uren.map(u => [X(u), Y(zonF(u))] as [number, number])
  const verbruik = uren.map(u => [X(u), Y(verbruikF(u))] as [number, number])
  const lijn = (pt: [number, number][]) => pt.map((q, i) => `${i ? 'L' : 'M'}${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(' ')
  // Overschot (opslaan): tussen zon en verbruik waar de zon hoger is
  const over = uren.filter(u => zonF(u) > verbruikF(u))
  const opslaan = over.length > 1
    ? `${lijn(over.map(u => [X(u), Y(zonF(u))]))} ${over.slice().reverse().map(u => `L${X(u).toFixed(1)},${Y(verbruikF(u)).toFixed(1)}`).join(' ')} Z`
    : ''
  // Uit de batterij: verbruik na zonsondergang tot de batterij leeg is (illustratief tot 01:00)
  const avond = uren.filter(u => u >= 17 && zonF(u) < verbruikF(u))
  const nacht = [...avond, 24]
  const gebruiken = `${lijn(nacht.map(u => [X(u), Y(Math.max(zonF(u), 0))]))} ${nacht.slice().reverse().map(u => `L${X(u).toFixed(1)},${Y(verbruikF(u)).toFixed(1)}`).join(' ')} Z`
  const soc: [number, number][] = ([[0, 0.3], [6.5, 0.1], [10, 0.1], [15, 0.95], [17.5, 0.95], [24, 0.3]] as [number, number][])
    .map(([u, f]) => [X(u), Y(f)])
  const banden = [{ van: 10, tot: 15.5, tekst: 'OPSLAAN' }, { van: 17.5, tot: 24, tekst: 'ZELF GEBRUIKEN' }]
  return (
    <figure className="od-grafiek">
      <div className="od-grafiek-kop">
        <figcaption className="od-grafiek-titel">Een zonnige dag met een thuisbatterij</figcaption>
        <span className="od-mono" style={{ color: STEEL, fontSize: 11 }}>Illustratie</span>
      </div>
      <div className="od-grafiek-schuif">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Illustratie van een zonnige dag. Overdag wekken de zonnepanelen meer op dan u verbruikt; de batterij slaat dat overschot op. ’s Avonds en ’s nachts gebruikt u die stroom zelf in plaats van stroom van het net.">
        {banden.map(b => (
          <g key={b.tekst}>
            <rect x={X(b.van)} y={y0} width={X(b.tot) - X(b.van)} height={y1 - y0} rx={6} fill={b.tekst === 'OPSLAAN' ? '#EAF2FC' : '#E9EDF3'} />
            <text x={(X(b.van) + X(b.tot)) / 2} y={y0 + 14} textAnchor="middle" fontSize="10" fontWeight="600" letterSpacing="1.4"
              fill={b.tekst === 'OPSLAAN' ? ACCENT_DONKER : INK}>{b.tekst}</text>
          </g>
        ))}
        <line x1={x0} x2={x1} y1={y1} y2={y1} stroke={LINE} strokeWidth={1} />
        {[0, 6, 12, 18, 24].map(u => (
          <text key={u} x={X(u)} y={y1 + 20} textAnchor="middle" fontSize="12" fill={STEEL}>{String(u).padStart(2, '0')}:00</text>
        ))}
        {opslaan && <path d={opslaan} fill={ACCENT} opacity={0.28} />}
        <path d={gebruiken} fill={INK} opacity={0.16} />
        <path d={`${lijn(zon)} L${x1},${y1} L${x0},${y1} Z`} fill={ACCENT} opacity={0.07} />
        <path d={lijn(zon)} fill="none" stroke={ACCENT} strokeWidth={3} strokeLinejoin="round" />
        <path d={lijn(verbruik)} fill="none" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
        <path d={lijn(soc)} fill="none" stroke={SKY} strokeWidth={2} strokeDasharray="5 5" strokeLinejoin="round" />
      </svg>
      </div>
      <ul className="od-legenda">
        <li><i style={{ background: ACCENT, height: 3 }} />Zonnestroom</li>
        <li><i style={{ background: INK, height: 3 }} />Uw verbruik</li>
        <li><i style={{ background: ACCENT, opacity: 0.4, border: `1px solid ${ACCENT_LICHT}` }} />Opslaan in de batterij</li>
        <li><i style={{ background: INK, opacity: 0.25 }} />Uit de batterij</li>
        <li><i style={{ background: `repeating-linear-gradient(90deg, ${SKY} 0 5px, transparent 5px 9px)`, height: 2 }} />Laadstand batterij</li>
      </ul>
    </figure>
  )
}

function RekenBlok({ nr, titel, b, zon }: { nr: number | null; titel: string; b: NonNullable<Rekenvoorbeeld['blokken'][0]>; zon?: boolean }) {
  return (
    <div className="od-reken-blok">
      <div className="od-mono od-reken-kop">{nr === null ? 'Per dag' : `Blok ${nr}`}</div>
      <h3 className="od-reken-titel">{titel}</h3>
      <div style={{ marginTop: 12 }}>
        <div className="od-reken-rij"><span>{zon ? 'Anders teruggeleverd voor' : 'Laden voor'}</span><b>{fmtPrijsKwh(b.laad)} per kWh</b></div>
        <div className="od-reken-rij"><span>{zon ? 'Niet ingekocht van het net' : 'Leveren voor'}</span><b>{fmtPrijsKwh(b.lever)} per kWh</b></div>
        <div className="od-reken-rij"><span>Verschil</span><b>{fmtPrijsKwh(b.verschil)} per kWh</b></div>
        <div className="od-reken-rij"><span>{zon ? 'Eigen zonnestroom per dag' : 'Hoeveelheid'}</span><b>{fmtKwh(b.kwh)}</b></div>
        <div className="od-reken-rij od-reken-som"><span>{zon ? 'Besparing per dag' : 'Opbrengst'}</span><b>{formatEuro(b.opbrengst)}</b></div>
      </div>
    </div>
  )
}

function HfdEigenZon({ nr, rv }: { nr: number; rv: Rekenvoorbeeld }) {
  const b = rv.blokken[1] ?? rv.blokken[0]
  if (!b) return null
  return (
    <Hoofdstuk nr={nr} boven="Eigen zonnestroom" titel="Overdag opslaan." accent="’s Avonds zelf gebruiken."
      intro="Zonnestroom die u overdag niet direct verbruikt, gaat nu het net op. Daar krijgt u weinig voor terug, zeker nu de salderingsregeling per 1 januari 2027 stopt. De batterij slaat die stroom op, zodat u hem ’s avonds en ’s nachts zelf gebruikt in plaats van stroom in te kopen. Het verschil is uw besparing.">
      <ZonGrafiek />
      <h3 className="od-mono od-sub">Rekenvoorbeeld</h3>
      <div className="od-reken" style={{ gridTemplateColumns: '1fr', maxWidth: 520 }}>
        <RekenBlok nr={null} titel="Zonnestroom van overdag naar de avond" b={b} zon />
      </div>
      <dl className="od-uitkomst">
        <div><dt className="od-mono">Besparing per dag</dt><dd>{formatEuro(rv.perDag)}</dd></div>
        <div><dt className="od-mono">Indicatie per jaar</dt><dd>{euroRond(rv.perJaar)}<small>indicatief</small></dd></div>
      </dl>
      <p className="od-formule">
        {fmtKwh(b.kwh)} × {fmtPrijsKwh(b.verschil)} = <b>{formatEuro(rv.perDag)}</b> per dag. Per jaar: {formatEuro(rv.perDag)} × {fmtGetal(rv.dagenPerJaar, 0)} dagen met voldoende zon ≈ <b>{euroRond(rv.perJaarBerekend)}</b>.
        {rv.handmatig && rv.perJaar !== rv.perJaarBerekend && <> Voor uw situatie schatten wij de besparing op <b>{euroRond(rv.perJaar)}</b> per jaar.</>}
      </p>
      <p className="od-formule">
        Dit is een indicatie, geen garantie. De werkelijke besparing hangt af van de energieprijzen, uw energiecontract, uw verbruik en opwek en de instellingen van het systeem.
      </p>
    </Hoofdstuk>
  )
}

export function HfdVerdienen({ nr, rv }: { nr: number; rv: Rekenvoorbeeld }) {
  if (rv.soort === 'zon') return <HfdEigenZon nr={nr} rv={rv} />
  const [b1, b2] = rv.blokken
  const gevuld = [b1, b2].filter(Boolean).length
  const somTekst = gevuld === 2 && rv.cycliPerDag === 2
    ? <>Opbrengst blok 1 + blok 2 = <b>{formatEuro(rv.perDag)}</b> per dag</>
    : <>Gemiddelde opbrengst per blok × {fmtGetal(rv.cycliPerDag, 2)} {rv.cycliPerDag === 1 ? 'keer' : 'keer'} laden en leveren per dag = <b>{formatEuro(rv.perDag)}</b> per dag</>
  return (
    <Hoofdstuk nr={nr} boven="Slim verdienen" titel="Laden als het goedkoop is." accent="Leveren als het duur is."
      intro="Met een dynamisch energiecontract verandert de stroomprijs elk uur. De batterij laadt op de goedkope momenten en levert op de dure: aan uw eigen huis of terug aan het net. Het prijsverschil is uw opbrengst.">
      <DagGrafiek rv={rv} />
      <h3 className="od-mono od-sub">Rekenvoorbeeld</h3>
      <div className="od-reken" style={gevuld === 1 ? { gridTemplateColumns: '1fr', maxWidth: 520 } : undefined}>
        {b1 && <RekenBlok nr={1} titel="Nacht naar ochtendpiek" b={b1} />}
        {b2 && <RekenBlok nr={b1 ? 2 : 1} titel="Middag naar avondpiek" b={b2} />}
      </div>
      <dl className="od-uitkomst">
        <div><dt className="od-mono">Opbrengst per dag</dt><dd>{formatEuro(rv.perDag)}</dd></div>
        <div><dt className="od-mono">Indicatie per jaar</dt><dd>{euroRond(rv.perJaar)}<small>indicatief</small></dd></div>
      </dl>
      <p className="od-formule">
        {somTekst}. Per jaar: {formatEuro(rv.perDag)} × {fmtGetal(rv.dagenPerJaar, 0)} dagen ≈ <b>{euroRond(rv.perJaarBerekend)}</b>.
        {rv.handmatig && rv.perJaar !== rv.perJaarBerekend && <> Voor uw situatie schatten wij de opbrengst op <b>{euroRond(rv.perJaar)}</b> per jaar.</>}
      </p>
      <p className="od-formule">
        Dit is een indicatie, geen garantie. De werkelijke opbrengst hangt af van de energieprijzen, uw energiecontract, uw verbruik en opwek en de instellingen van het systeem.
      </p>
    </Hoofdstuk>
  )
}

/* ---------- 3. Het systeem ---------- */

export function HfdSysteem({ nr, s }: { nr: number; s: Systeem }) {
  const celtype = s.module?.specs.celtype
  const garantie = s.module?.garantie_jaren ?? s.omvormer?.garantie_jaren ?? null
  const kenmerken = [
    s.totaalKwh !== null && {
      waarde: <>{fmtGetal(s.totaalKwh, 1)} <span>kWh</span></>,
      tekst: s.kwhPerModule && s.modules > 1
        ? `${s.modules} modules van ${fmtKwh(s.kwhPerModule)}${s.maxModules ? `, uit te breiden tot ${fmtGetal(s.maxModules, 0)} modules` : ''}.`
        : `Opslag voor uw eigen zonnestroom${s.maxModules ? `, uit te breiden tot ${fmtGetal(s.maxModules, 0)} modules` : ''}.`,
    },
    s.omvormerKw !== null && {
      waarde: <>{fmtGetal(s.omvormerKw, 1)} <span>kW</span></>,
      tekst: `Omvormer die laadt en levert${s.fasen ? `, ${s.fasen} aangesloten` : ''}.`,
    },
    celtype && { waarde: <>{celtype.split(/[\s(]/)[0]}</>, tekst: `Celtype: ${celtype}.` },
    garantie !== null && { waarde: <>{fmtGetal(garantie, 0)} <span>jaar</span></>, tekst: 'Fabrieksgarantie volgens de voorwaarden van de fabrikant.' },
  ].filter(Boolean).slice(0, 3) as { waarde: ReactNode; tekst: string }[]

  const batterij = s.module ? rijen([
    ['Batterij', productNaam(s.module)],
    s.kwhPerModule !== null && s.modules > 0 && ['Configuratie', `${s.modules} × ${fmtKwh(s.kwhPerModule)}`],
    s.totaalKwh !== null && ['Totale opslag', fmtKwh(s.totaalKwh)],
    s.bruikbaarKwh !== null && ['Bruikbaar', fmtKwh(s.bruikbaarKwh)],
  ]) : []
  const omvormer = s.omvormer ? rijen([
    ['Omvormer', productNaam(s.omvormer)],
    s.omvormerKw !== null && ['Vermogen', kw(s.omvormerKw)],
    s.fasen && ['Aansluiting', s.fasen],
  ]) : []
  const foto = s.module?.foto_url ? s.module : s.omvormer?.foto_url ? s.omvormer : null

  return (
    <Hoofdstuk nr={nr} boven="Het systeem" titel="Eén systeem," accent="afgestemd op uw huis."
      intro="Een omvormer en batterijmodules die samen uw zonnestroom, de stroom van het net en uw verbruik regelen. U volgt alles in de app.">
      <BatterijStappen />
      {kenmerken.length > 0 && (
        <ul className="od-kenmerken" style={{ marginTop: 44 }}>
          {kenmerken.map((k, i) => (
            <li className="od-kenmerk" key={i}>
              <div className="od-kenmerk-waarde">{k.waarde}</div>
              <div className="od-kenmerk-tekst">{k.tekst}</div>
            </li>
          ))}
        </ul>
      )}
      {(batterij.length > 0 || omvormer.length > 0 || foto) && (
        <div className={`od-sys${foto && (batterij.length || omvormer.length) ? '' : ' od-sys-enkel'}`} style={{ marginTop: 32 }}>
          {(batterij.length > 0 || omvormer.length > 0) && (
            <div style={{ display: 'grid', gap: 20 }}>
              <Tabel rijen={batterij} />
              <Tabel rijen={omvormer} />
            </div>
          )}
          <ProductFoto p={foto} />
        </div>
      )}
    </Hoofdstuk>
  )
}

/* ---------- 4. Specificaties ---------- */

export function heeftSpecs(s: Systeem) {
  return Object.keys(s.module?.specs ?? {}).length + Object.keys(s.omvormer?.specs ?? {}).length > 0
}

export function HfdSpecificaties({ nr, s }: { nr: number; s: Systeem }) {
  const m = s.module?.specs ?? {}
  const o = s.omvormer?.specs ?? {}
  const rendement = getal(o.rendement_pct)
  const garantie = s.module?.garantie_jaren ?? s.omvormer?.garantie_jaren ?? null
  const cijfers = ([
    s.totaalKwh !== null && { k: 'Opslag', v: fmtGetal(s.totaalKwh, 1), e: 'kWh' },
    s.omvormerKw !== null && { k: 'Vermogen', v: fmtGetal(s.omvormerKw, 1), e: 'kW' },
    rendement !== null && { k: 'Rendement tot', v: fmtGetal(rendement, 1), e: '%' },
    garantie !== null && { k: 'Garantie', v: fmtGetal(garantie, 0), e: 'jaar' },
  ].filter(Boolean) as { k: string; v: string; e: string }[])

  const batterij = s.module ? rijen([
    ['Model', productNaam(s.module)],
    s.kwhPerModule !== null && ['Capaciteit per module', fmtKwh(s.kwhPerModule)],
    s.kwhPerModule !== null && s.modules > 1 && ['Configuratie', `${s.modules} × ${fmtKwh(s.kwhPerModule)} = ${fmtKwh(s.totaalKwh!)}`],
    s.bruikbaarKwh !== null && ['Bruikbare capaciteit', fmtKwh(s.bruikbaarKwh)],
    m.ontlaaddiepte_pct && ['Ontlaaddiepte', metEenheid(m.ontlaaddiepte_pct, '%')],
    m.celtype && ['Celtype', m.celtype],
    m.cycli && ['Laadcycli', m.cycli],
    m.gewicht_kg && ['Gewicht per module', metEenheid(m.gewicht_kg, 'kg')],
    m.afmetingen && ['Afmetingen per module', metEenheid(m.afmetingen, 'mm')],
    m.ip_klasse && ['Beschermingsklasse', m.ip_klasse],
    m.max_modules && ['Uitbreidbaar tot', `${m.max_modules} modules`],
  ]) : []
  const omvormer = s.omvormer ? rijen([
    ['Model', productNaam(s.omvormer)],
    o.vermogen_kw && ['Nominaal vermogen', metEenheid(o.vermogen_kw, 'kW')],
    o.fasen && ['Aansluiting', o.fasen],
    o.max_pv_kwp && ['Max. zonnepanelen', metEenheid(o.max_pv_kwp, 'kWp')],
    o.mppt && ['MPPT-ingangen', o.mppt],
    o.rendement_pct && ['Max. rendement', metEenheid(o.rendement_pct, '%')],
    o.noodstroom_kw && ['Noodstroomvermogen', metEenheid(o.noodstroom_kw, 'kW')],
    o.omschakeltijd && ['Omschakeltijd noodstroom', o.omschakeltijd],
    o.gewicht_kg && ['Gewicht', metEenheid(o.gewicht_kg, 'kg')],
    o.afmetingen && ['Afmetingen', metEenheid(o.afmetingen, 'mm')],
    o.ip_klasse && ['Beschermingsklasse', o.ip_klasse],
  ]) : []
  const temp = m.temperatuur || o.temperatuur
  const comm = o.communicatie || m.communicatie
  const plaatsing = rijen([
    s.gewichtKg !== null && ['Totaalgewicht systeem', `${fmtGetal(s.gewichtKg, 1)} kg`],
    temp && ['Werktemperatuur', temp],
    comm && ['Communicatie', comm],
    s.module?.garantie_jaren != null && ['Garantie batterij', `${fmtGetal(s.module.garantie_jaren, 0)} jaar fabrieksgarantie`],
    s.omvormer?.garantie_jaren != null && ['Garantie omvormer', `${fmtGetal(s.omvormer.garantie_jaren, 0)} jaar fabrieksgarantie`],
    ['Garantie installatie', '1 jaar op de uitgevoerde werkzaamheden'],
  ])
  const bronnen = Array.from(new Set([s.module?.datasheet_bron, s.omvormer?.datasheet_bron].filter(Boolean)))
  const foto = s.omvormer?.foto_url ? s.omvormer : s.module?.foto_url ? s.module : null

  return (
    <Hoofdstuk nr={nr} boven="Specificaties" titel="De cijfers," accent="uit de datasheet.">
      {(foto || cijfers.length > 0) && (
        <div className={foto && cijfers.length ? 'od-spec-kop' : undefined}>
          <ProductFoto p={foto} />
          {cijfers.length > 0 && (
            <dl className="od-cijfers" style={{ ['--od-n' as any]: cijfers.length }}>
              {cijfers.map(c => <div className="od-cijfer" key={c.k}><dt className="od-mono">{c.k}</dt><dd>{c.v}<span>{c.e}</span></dd></div>)}
            </dl>
          )}
        </div>
      )}
      <div className="od-tabellen" style={{ marginTop: 32 }}>
        {batterij.length > 0 && <Tabel titel="Batterij" rijen={batterij} />}
        <div>
          {omvormer.length > 0 && <Tabel titel="Omvormer" rijen={omvormer} />}
          <Tabel titel="Systeem, plaatsing en garantie" rijen={plaatsing} />
        </div>
      </div>
      {bronnen.length > 0 && <p className="od-bron">Bron: {bronnen.join('; ')}. Specificaties kunnen per productversie verschillen.</p>}
    </Hoofdstuk>
  )
}

/* ---------- 5. Noodstroom ---------- */

const BLIJFT_WERKEN = ['Verlichting', 'Koelkast en vriezer', 'Internet en wifi', 'Cv-ketel en pomp', 'Opladen van telefoon en laptop']

export function HfdNoodstroom({ nr, c, s, btwPct }: { nr: number; c: BatterijConfig; s: Systeem; btwPct: number }) {
  const ns = c.noodstroom
  const omschakel = s.omvormer?.specs.omschakeltijd
  const cijfers = ([
    ns.reserve_kwh !== null && { k: 'Reserve bij uitval', v: fmtGetal(ns.reserve_kwh, 1), e: 'kWh' },
    s.noodstroomKw !== null && { k: 'Vermogen', v: fmtGetal(s.noodstroomKw, 1), e: 'kW' },
    omschakel && { k: 'Omschakeltijd', v: omschakel, e: '' },
  ].filter(Boolean) as { k: string; v: string; e: string }[])
  return (
    <Hoofdstuk nr={nr} boven="Noodstroom" titel="Stroom uitgevallen?" accent="Uw huis blijft aan."
      intro="Valt de stroom uit, dan schakelt het systeem over op de batterij. Wat op de noodstroomgroep zit, blijft gewoon werken.">
      {ns.stand === 'inbegrepen' ? (
        <div className="od-ns-status in">
          <span className="od-vink" aria-hidden="true"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg></span>
          <div><strong>Noodstroom zit in de prijs van deze offerte.</strong></div>
        </div>
      ) : (
        <div className="od-ns-status optie">
          <div>
            <strong>Noodstroom is een optie en zit niet in het totaal.</strong>
            <div className="od-klein">
              {ns.meerprijs_ex !== null
                ? <>Meerprijs {formatEuro(ns.meerprijs_ex)} excl. btw ({formatEuro(ns.meerprijs_ex * (1 + btwPct / 100))} incl. {btwPct}% btw). Laat het ons weten als u dit erbij wilt.</>
                : <>Wilt u noodstroom erbij? Laat het ons weten, dan maken wij de prijs voor u op.</>}
            </div>
          </div>
        </div>
      )}
      {cijfers.length > 0 && (
        <dl className="od-cijfers" style={{ ['--od-n' as any]: cijfers.length, marginTop: 24 }}>
          {cijfers.map(x => <div className="od-cijfer" key={x.k}><dt className="od-mono">{x.k}</dt><dd>{x.v}{x.e && <span>{x.e}</span>}</dd></div>)}
        </dl>
      )}
      <div className="od-twee" style={{ marginTop: 32, alignItems: 'start' }}>
        <div>
          <h3 className="od-mono od-sub" style={{ marginTop: 0 }}>Meestal op de noodstroom</h3>
          <div className="od-kaart">
            <ul className="od-punten">{BLIJFT_WERKEN.map(p => <Punt key={p}>{p}</Punt>)}</ul>
          </div>
        </div>
        <div>
          <h3 className="od-mono od-sub" style={{ marginTop: 0 }}>Goed om te weten</h3>
          <div className="od-kaart">
            <ul className="od-punten">
              <Punt>Welke groepen op de noodstroom komen, spreken wij samen met u af.</Punt>
              <Punt>Grote verbruikers, zoals een laadpaal of warmtepomp, zetten wij meestal niet op de noodstroom.</Punt>
              {ns.reserve_kwh !== null && <Punt>Er blijft altijd {fmtKwh(ns.reserve_kwh)} in de batterij achter voor een stroomstoring.</Punt>}
            </ul>
          </div>
        </div>
      </div>
    </Hoofdstuk>
  )
}

/* ---------- 6. Investering: btw-teruggaaf en netto ---------- */

export function BatterijNetto({ c, netto }: { c: BatterijConfig; netto: number | null }) {
  if (netto === null || !c.btw.teruggaaf) return null
  return (
    <div className="od-totals" style={{ marginTop: 6 }}>
      <div className="od-totals-box od-netto">
        {netto !== null && c.btw.teruggaaf && (
          <>
            <div className="od-tot-row">
              <span className="od-tot-l">Btw-teruggaaf<Indicatief /></span>
              <span className="od-tot-v">− {formatEuro(c.btw.teruggaaf)}</span>
            </div>
            <div className="od-netto-final">
              <span className="od-l od-mono">Netto investering</span>
              <span className="od-v">{formatEuro(netto)}</span>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

/* ---------- 7. Inbegrepen en btw ---------- */

export function BatterijInbegrepen({ c }: { c: BatterijConfig }) {
  const dynamisch = c.rekenvoorbeeld.aan && c.rekenvoorbeeld.soort !== 'zon'
  const niet = [
    'Bouwkundig werk, zoals breken, boren door dragende muren of stucwerk',
    'Aanpassingen aan de installatie die niet in deze offerte staan; die bespreken wij altijd eerst met u',
    c.noodstroom.stand !== 'inbegrepen' && 'Noodstroomvoorziening, tenzij u die als optie kiest',
    dynamisch && 'Het dynamische energiecontract: dat sluit u zelf af bij een energieleverancier',
    'Het terugvragen van btw bij de Belastingdienst: dat regelt u zelf',
  ].filter(Boolean) as string[]
  return (
    <>
      <div className="od-twee" style={{ alignItems: 'start' }}>
        <div>
          <h3 className="od-mono od-sub" style={{ marginTop: 0 }}>Inbegrepen</h3>
          <div className="od-kaart">
            <ul className="od-punten">
              {BATTERIJ_INBEGREPEN.map(p => <Punt key={p}>{p}</Punt>)}
              {c.noodstroom.stand === 'inbegrepen' && <Punt>Noodstroomvoorziening</Punt>}
            </ul>
          </div>
        </div>
        <div>
          <h3 className="od-mono od-sub" style={{ marginTop: 0 }}>Niet inbegrepen</h3>
          <div className="od-kaart">
            <ul className="od-punten od-niet">{niet.map(p => <Punt key={p}>{p}</Punt>)}</ul>
          </div>
        </div>
      </div>
      {c.btw.aan && (
        <>
          <h3 className="od-mono od-sub">Mogelijke btw-teruggaaf</h3>
          <div className="od-btw">
            <p>
              In bepaalde situaties kunt u de btw op de aanschaf en installatie van een thuisbatterij terugvragen. Dit kan alleen
              als u de batterij gebruikt voor de in- en verkoop van stroom en voldoet aan de voorwaarden van de Belastingdienst. Zo
              zijn onder meer een geschikt energiemanagementsysteem (EMS), een dynamisch energiecontract en een vergoeding voor
              teruggeleverde stroom vereist. Ook moeten de factuur en het energiecontract op uw naam staan. Deelname aan de KOR kan
              gevolgen hebben voor uw recht op btw-aftrek.
            </p>
            <p>
              Als u btw terugvraagt, kunnen daar verplichtingen bij horen, zoals btw-aangifte doen en btw betalen over de ontvangen
              vergoeding en het privégebruik van de batterij. Of u recht hebt op teruggaaf en hoeveel u kunt terugvragen, hangt af van
              uw persoonlijke situatie en de regels die voor u gelden.
            </p>
            <p>
              <strong>U bent zelf verantwoordelijk voor uw aangifte en een eventuele aanvraag van btw-teruggaaf.</strong> Ozvolt
              Elektrotechniek verzorgt deze niet en kan niet garanderen dat de Belastingdienst btw teruggeeft. Dit is geen fiscaal advies.
            </p>
            <p>
              <strong>{c.btw.teruggaaf
                ? `Het bedrag van ${formatEuro(c.btw.teruggaaf)} is een indicatieve berekening op basis van aannames en is geen gegarandeerde teruggaaf.`
                : 'Bedragen zijn indicatieve berekeningen op basis van aannames en geen gegarandeerde teruggaaf.'}</strong>{' '}
              Laat uw situatie vooraf beoordelen door een belastingadviseur of de Belastingdienst.
            </p>
          </div>
        </>
      )}
      <h3 className="od-mono od-sub">Over de indicaties in deze offerte</h3>
      <div className="od-btw">
        <p>
          Alle bedragen voor opbrengst, besparing en btw-teruggaaf in deze offerte zijn <strong>indicaties, geen garantie</strong>.
          Ze zijn gebaseerd op aannames over energieprijzen, uw verbruik en opwek en de instellingen van het systeem. De werkelijke
          uitkomst kan hoger of lager zijn. Aan deze indicaties kunnen geen rechten worden ontleend.
        </p>
      </div>
    </>
  )
}
