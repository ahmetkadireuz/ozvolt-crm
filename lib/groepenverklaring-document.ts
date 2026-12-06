// Bouwt het printbare document van de groepenverklaring: kasttekening (SVG) + groepenlijst.
// Alle invoer wordt ge-escapet; de kast komt opgeschoond binnen via leesKast().

import { Kast, KastComponent, RIJ_MODULES, SOORTEN, formatPostcode, isGroep, rijBreedte } from '@/lib/groepenkast'

const NAVY = '#1d2f4c'
const NAVY2 = '#162440'
const GREEN = '#1a7a3c'
const ROOD = '#c62828' // hoofdschakelaar

// Gekleurd vlak als SVG: wordt ook afgedrukt als de browser achtergrondkleuren weglaat (o.a. iPhone/iPad)
const vlak = (kleur: string) => `<svg class="vlak" viewBox="0 0 10 10" preserveAspectRatio="none" aria-hidden="true"><rect width="10" height="10" fill="${kleur}"/></svg>`

export function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

const tekst = (v: unknown, max = 200) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : '')
const ofStreep = (v: unknown, max?: number) => esc(tekst(v, max)) || '—'

function kort(s: string, max: number) {
  if (max < 1) return ''
  return s.length <= max ? s : s.slice(0, Math.max(1, max - 1)) + '…'
}

function datumTekst(v: unknown): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(tekst(v))
  if (!m) return '—'
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  if (isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
}

// ── Kasttekening ─────────────────────────────────────────
const KLEUR: Record<string, { band: string; bandTekst: string }> = {
  hoofdschakelaar: { band: ROOD, bandTekst: '#fff' },
  aardlek:         { band: GREEN, bandTekst: '#fff' },
  automaat:        { band: '#e3e9f1', bandTekst: NAVY },
  kookgroep:       { band: '#c9d5e6', bandTekst: NAVY },
  aardlekautomaat: { band: '#d5ecdc', bandTekst: '#14532d' },
}

export function kastSvg(kast: Kast): string {
  const rijen = kast.length ? kast : [[]]
  const W = 600, PAD = 12, RIJ_H = 62, GAT = 7
  const eenheden = Math.max(RIJ_MODULES, ...rijen.map(rijBreedte))
  const modW = (W - 2 * PAD - 8) / eenheden
  const H = 2 * PAD + rijen.length * RIJ_H + (rijen.length - 1) * GAT

  let uit = `<rect x="0.75" y="0.75" width="${W - 1.5}" height="${H - 1.5}" rx="10" fill="#f6f8fb" stroke="${NAVY}" stroke-width="1.5"/>`

  rijen.forEach((rij, r) => {
    const y = PAD + r * (RIJ_H + GAT)
    // DIN-rail
    uit += `<rect x="${PAD}" y="${y}" width="${W - 2 * PAD}" height="${RIJ_H}" rx="6" fill="#e9eef5"/>`
    uit += `<rect x="${PAD}" y="${y + RIJ_H / 2 - 6}" width="${W - 2 * PAD}" height="12" fill="#d3dbe6"/>`

    let x = PAD + 4
    for (const c of rij) {
      const w = SOORTEN[c.soort].breedte * modW
      uit += moduleSvg(c, x + 1, y + 5, w - 2, RIJ_H - 10)
      x += w
    }
  })

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Tekening van de groepenkast" style="display:block;font-family:Poppins,Arial,sans-serif">${uit}</svg>`
}

function moduleSvg(c: KastComponent, x: number, y: number, w: number, h: number): string {
  const f = (n: number) => n.toFixed(1)
  if (c.soort === 'leeg') {
    return `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="4" fill="#f6f8fb" stroke="#b8c4d4" stroke-width="1" stroke-dasharray="3 3"/>`
  }
  const k = KLEUR[c.soort]
  const cx = x + w / 2
  const nummer = kort(c.nummer, Math.floor((w - 6) / 10.5))
  const waarde = kort(c.waarde, Math.floor((w - 4) / 3.9))
  const label = kort(SOORTEN[c.soort].kort.toUpperCase(), Math.floor((w - 4) / 4.1))
  const hendel = c.soort === 'hoofdschakelaar' ? ROOD : c.soort === 'aardlek' || c.soort === 'aardlekautomaat' ? GREEN : NAVY
  return `<g>
    <rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="4" fill="#fff" stroke="${NAVY}" stroke-width="1.2"/>
    <path d="M${f(x + 0.6)} ${f(y + 11)}V${f(y + 4)}a3.4 3.4 0 0 1 3.4-3.4H${f(x + w - 4)}a3.4 3.4 0 0 1 3.4 3.4V${f(y + 11)}Z" fill="${k.band}"/>
    <text x="${f(cx)}" y="${f(y + 8.4)}" text-anchor="middle" font-size="6" font-weight="700" letter-spacing=".3" fill="${k.bandTekst}">${esc(label)}</text>
    <text x="${f(cx)}" y="${f(y + 27)}" text-anchor="middle" font-size="16" font-weight="800" fill="${NAVY}">${esc(nummer)}</text>
    <text x="${f(cx)}" y="${f(y + 36.5)}" text-anchor="middle" font-size="7" font-weight="600" fill="#475569">${esc(waarde)}</text>
    <rect x="${f(cx - 6)}" y="${f(y + h - 11.5)}" width="12" height="7.5" rx="2" fill="${hendel}"/>
  </g>`
}

// ── Groepenlijst ─────────────────────────────────────────
function lijstTabel(items: KastComponent[]): string {
  const rijen = items.map(c => `
        <tr>
          <td class="nr">${ofStreep(c.nummer)}</td>
          <td class="soort">${esc(SOORTEN[c.soort].label)}</td>
          <td>${ofStreep(c.omschrijving)}</td>
          <td class="waarde">${ofStreep(c.waarde)}</td>
        </tr>`).join('')
  return `<table class="lijst">
      <thead><tr>${['Nr.', 'Component', 'Omschrijving', 'Waarde'].map((k, i) => `<th${i === 0 ? ' class="nr"' : ''}>${vlak(NAVY)}<span>${k}</span></th>`).join('')}</tr></thead>
      <tbody>${rijen}</tbody>
    </table>`
}

export type GroepenverklaringInvoer = {
  form: Record<string, unknown>
  kast: Kast
  klantNaam?: unknown
  klusNaam?: unknown
  logoSrc: string
}

export function groepenverklaringHtml({ form, kast, klantNaam, klusNaam, logoSrc }: GroepenverklaringInvoer): string {
  const alle = kast.flat()
  const items = alle.filter(c => c.soort !== 'leeg')
  const aantalGroepen = alle.filter(c => isGroep(c.soort)).length
  const aantalAardlek = alle.filter(c => c.soort === 'aardlek').length
  const aantalAla = alle.filter(c => c.soort === 'aardlekautomaat').length
  const aardlekTekst = [
    aantalAardlek ? `${aantalAardlek} aardlekschakelaar${aantalAardlek > 1 ? 's' : ''}` : '',
    aantalAla ? `${aantalAla} aardlekautoma${aantalAla > 1 ? 'ten' : 'at'}` : '',
  ].filter(Boolean).join(', ') || '—'

  const datum = datumTekst(form.installatiedatum)
  const hoofdzekering = tekst(form.hoofdzekering, 10).replace(/\s*A$/i, '')
  const plaatsRegel = [formatPostcode(tekst(form.postcode, 12)), tekst(form.plaats, 80)].filter(Boolean).join(' ')
  const klant = tekst(klantNaam, 120)
  const installateur = tekst(form.installateurNaam, 80)
  const opmerkingen = tekst(form.opmerkingen, 1000)

  // Bij een lange lijst twee kolommen naast elkaar, zodat alles op één A4 blijft
  const splits = items.length > 10 ? Math.ceil(items.length / 2) : items.length
  const lijst = items.length === 0
    ? '<p class="leeg">Er zijn geen componenten ingevuld.</p>'
    : items.length > 10
      ? `<div class="lijst-2">${lijstTabel(items.slice(0, splits))}${lijstTabel(items.slice(splits))}</div>`
      : lijstTabel(items)

  const meta = (label: string, waarde: string) => `<div class="meta"><span class="meta-k">${label}</span><span class="meta-v">${waarde}</span></div>`
  const adres = esc(tekst(form.adres, 120))
  const klus = esc(tekst(klusNaam, 120))

  // Opbouw en kleuren volgen de offerte-/factuur-pdf: navy kop met logo, streep, kaarten, navy tabelkop.
  return `<!DOCTYPE html>
<html lang="nl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Groepenverklaring — ${esc(klant || 'Klant')}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700;800&display=swap" rel="stylesheet">
  <style>
    @page { size: A4; margin: 0; }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { font-family: 'Poppins', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; font-size: 9.5pt; line-height: 1.45; color: ${NAVY}; background: #e8edf3; -webkit-font-smoothing: antialiased; }
    .page { width: 210mm; max-width: 100%; margin: 20px auto; background: #fff; box-shadow: 0 10px 40px rgba(15,23,42,.12); }
    .vlak { position: absolute; inset: 0; width: 100%; height: 100%; }

    /* Kop */
    .header { display: grid; grid-template-columns: 1fr auto; color: #fff; }
    .header-left, .header-right { position: relative; overflow: hidden; }
    .header-left > *:not(.vlak), .header-right > *:not(.vlak), .stripe > *:not(.vlak) { position: relative; }
    .header-left { background: ${NAVY}; padding: 15px 44px 12px; }
    .header-right { background: ${NAVY2}; padding: 15px 44px 12px; text-align: right; display: flex; flex-direction: column; justify-content: center; min-width: 250px; }
    .logo-img { height: 40px; width: auto; display: block; margin-bottom: 7px; }
    .merk { font-size: 20pt; font-weight: 800; color: #fff; margin-bottom: 9px; }
    .company-info { font-size: 7.5pt; color: rgba(255,255,255,.62); line-height: 1.6; }
    .company-info strong { color: rgba(255,255,255,.9); font-weight: 600; }
    .doc-label { font-size: 7pt; font-weight: 700; letter-spacing: .2em; text-transform: uppercase; color: rgba(255,255,255,.55); margin-bottom: 3px; }
    .doc-type { font-size: 19pt; font-weight: 800; color: #fff; line-height: 1.05; letter-spacing: -.4px; }
    .doc-nr { font-size: 8.5pt; font-weight: 600; color: rgba(255,255,255,.7); margin-top: 5px; }
    .stripe { position: relative; height: 5px; background: ${GREEN}; }

    .body { padding: 13px 44px 0; }

    /* Kaarten */
    .info-row { display: grid; grid-template-columns: 1fr 1.25fr; gap: 14px; }
    .info-card { background: #f0f4f8; border: 1px solid #d0dce8; border-radius: 10px; padding: 9px 16px; min-width: 0; }
    .info-card-label, .sec { font-size: 7pt; font-weight: 700; letter-spacing: .18em; text-transform: uppercase; color: ${GREEN}; }
    .info-card-label { margin-bottom: 5px; }
    .info-card h3 { font-size: 11.5pt; font-weight: 700; color: ${NAVY}; line-height: 1.25; margin-bottom: 2px; overflow-wrap: anywhere; }
    .info-card p { font-size: 9pt; color: #64748b; line-height: 1.55; overflow-wrap: anywhere; }
    .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 3px 16px; }
    .meta { min-width: 0; font-size: 9pt; line-height: 1.35; }
    .meta-k { display: block; font-size: 7pt; color: #64748b; }
    .meta-v { display: block; font-weight: 600; color: ${NAVY}; overflow-wrap: anywhere; }
    .opmerking { margin-top: 8px; font-size: 9pt; color: #64748b; white-space: pre-line; overflow-wrap: anywhere; }
    .opmerking b { color: ${NAVY}; font-weight: 600; }

    /* Sectietitel met lijn */
    .sec { display: flex; align-items: center; gap: 10px; margin: 10px 0 6px; }
    .sec::after { content: ''; flex: 1; border-top: 1px solid #d0dce8; }
    .sec small { color: #64748b; font-size: 7.5pt; font-weight: 500; letter-spacing: 0; text-transform: none; }

    .kast { break-inside: avoid; }

    /* Groepenlijst */
    .lijst { width: 100%; border-collapse: collapse; font-size: 9pt; }
    .lijst thead tr { background: ${NAVY}; }
    .lijst th { position: relative; overflow: hidden; text-align: left; font-size: 6.5pt; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: #fff; background: ${NAVY}; padding: 5px 8px; border-top: 1px solid ${NAVY}; border-bottom: 1px solid ${NAVY}; }
    .lijst td { padding: 3px 8px; border-bottom: 1px solid #d0dce8; vertical-align: top; overflow-wrap: anywhere; }
    .lijst tbody tr:nth-child(even) { background: #f8fafc; }
    .lijst tr { break-inside: avoid; }
    .lijst .nr { width: 38px; font-weight: 800; color: ${NAVY}; white-space: nowrap; }
    .lijst th.nr { color: #fff; }
    .lijst th span { position: relative; }
    .lijst .soort { color: #64748b; white-space: nowrap; }
    .lijst .waarde { white-space: nowrap; font-variant-numeric: tabular-nums; }
    .lijst-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0 16px; align-items: start; }
    .lijst-2 .lijst { font-size: 7.5pt; }
    .lijst-2 .lijst td, .lijst-2 .lijst th { padding: 2px 5px; }
    .lijst-2 .lijst th { padding-top: 4px; padding-bottom: 4px; }
    .leeg { color: #64748b; font-style: italic; }

    .verklaring { break-inside: avoid; border: 1px solid #d0dce8; border-left: 4px solid ${GREEN}; border-radius: 10px; background: #f0f4f8; padding: 9px 16px; color: ${NAVY}; }
    .ondertekening { break-inside: avoid; margin-top: 12px; display: grid; grid-template-columns: 1fr 1fr; gap: 32px; }
    .ondertekening b { display: block; font-size: 7pt; font-weight: 700; letter-spacing: .15em; text-transform: uppercase; color: #64748b; }
    .lijn { height: 30px; border-bottom: 1.5px solid ${NAVY}; margin-bottom: 4px; }
    .ondertekening small { font-size: 8pt; color: #64748b; }

    .footer { margin-top: 10px; background: #f0f4f8; border-top: 1px solid #d0dce8; border-bottom: 5px solid ${NAVY}; padding: 7px 44px; display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; font-size: 7.5pt; color: #64748b; }
    .footer strong { color: ${NAVY}; }

    @media print {
      body { background: #fff; }
      .page { width: auto; margin: 0; box-shadow: none; }
    }
    @media screen and (max-width: 640px) {
      .page { margin: 0; }
      .header { grid-template-columns: 1fr; }
      .header-left, .header-right { padding: 16px 18px; text-align: left; }
      .body { padding: 14px 18px 0; }
      .info-row, .lijst-2 { grid-template-columns: 1fr; }
      .footer { padding: 10px 18px; }
    }
  </style>
</head>
<body>
<div class="page">

  <div class="header">
    <div class="header-left">
      ${vlak(NAVY)}
      <img class="logo-img" src="${esc(logoSrc)}" alt="Ozvolt Elektrotechniek" onerror="this.outerHTML='<div class=&quot;merk&quot;>Ozvolt</div>'">
      <div class="company-info">
        <strong>Ozvolt Elektrotechniek</strong><br>
        KVK 99837366 · BTW NL005413208B33<br>
        06 449 98 789 · info@ozvoltelektro.nl
      </div>
    </div>
    <div class="header-right">
      ${vlak(NAVY2)}
      <div class="doc-label">Elektrische installatie</div>
      <div class="doc-type">Groepen&shy;verklaring</div>
      <div class="doc-nr">${esc(datum)}</div>
    </div>
  </div>
  <div class="stripe">${vlak(GREEN)}</div>

  <div class="body">

  <div class="info-row">
    <div class="info-card">
      <div class="info-card-label">Opgesteld voor</div>
      <h3>${esc(klant) || '—'}</h3>
      <p>
        ${adres ? adres + '<br>' : ''}
        ${plaatsRegel ? esc(plaatsRegel) + '<br>' : ''}
        ${klus ? 'Klus: ' + klus : ''}
      </p>
    </div>
    <div class="info-card">
      <div class="info-card-label">Installatie</div>
      <div class="meta-grid">
        ${meta('Installatiedatum', esc(datum))}
        ${meta('Installateur', esc(installateur) || '—')}
        ${meta('Aansluiting', ofStreep(form.aansluiting, 20))}
        ${meta('Hoofdzekering', hoofdzekering ? `${esc(hoofdzekering)} A` : '—')}
        ${meta('Aardlekbeveiliging', esc(aardlekTekst))}
        ${meta('Aantal groepen', String(aantalGroepen))}
      </div>
    </div>
  </div>
  ${opmerkingen ? `<div class="opmerking"><b>Opmerkingen:</b> ${esc(opmerkingen)}</div>` : ''}

  <div class="kast">
    <div class="sec">Indeling groepenkast <small>de nummers komen overeen met de groepenlijst</small></div>
    ${kastSvg(kast)}
  </div>

  <div class="sec">Groepenlijst</div>
  ${lijst}

  <div class="sec">Verklaring</div>
  <div class="verklaring">
    Ondergetekende verklaart dat de elektrische installatie op bovengenoemd adres vakkundig is aangelegd
    en bij oplevering is gecontroleerd en veilig bevonden.
  </div>

  <div class="ondertekening">
    <div>
      <b>Installateur</b>
      <div class="lijn"></div>
      <small>${esc(installateur) || '—'} — ${esc(datum)}</small>
    </div>
    <div>
      <b>Opdrachtgever</b>
      <div class="lijn"></div>
      <small>${esc(klant) || '—'} — _______________</small>
    </div>
  </div>

  </div>

  <div class="footer">
    <span><strong>Ozvolt Elektrotechniek</strong> · KVK 99837366 · BTW NL005413208B33</span>
    <span>06 449 98 789 · info@ozvoltelektro.nl</span>
  </div>

</div>
<script>window.onload = function () { setTimeout(function () { window.print() }, 300) }</script>
</body>
</html>`
}
