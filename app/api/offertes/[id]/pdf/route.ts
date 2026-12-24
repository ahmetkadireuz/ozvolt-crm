import { haalKlantBlok } from '@/lib/klant-gegevens'
import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { berekenTotalen, betaalplanTermijnen, formatEuro } from '@/lib/utils'
import { requireSession } from '@/lib/session'
import { ibanAanwezig, ibanLeesbaar } from '@/lib/betalen'
import { getKlantSessie } from '@/lib/klant-sessie'
import { parseId } from '@/lib/validatie'
import { meerprijsInclBtw, parseUoItems, tekstBlokken, type UoItem } from '@/lib/uitgangspunten'
import { escapeHtml as esc } from '@/lib/tekst'
import { BEDRIJF_INFO, VERSIE_TEKSTEN } from '@/lib/bedrijf'
import { formatDatumLang, formatDatumTijd } from '@/lib/tijd'
import { regelVoorKlant } from '@/lib/producten-shared'

// Alle door gebruikers ingevoerde tekst gaat door esc() (één gedeelde helper, lib/tekst.ts):
// een "<b>" in een offerteregel werd eerder als HTML uitgevoerd.

/** Werkafspraken (wie doet wat) van de offerte; leeg = ''. */
function werkafsprakenHtml(ruw: unknown): string {
  let items: any[] = []
  if (Array.isArray(ruw)) items = ruw
  else if (typeof ruw === 'string') { try { const j = JSON.parse(ruw); if (Array.isArray(j)) items = j } catch {} }
  items = items.filter(i => String(i?.omschrijving ?? '').trim() || String(i?.toelichting ?? '').trim())
  if (items.length === 0) return ''
  const door = (d: unknown) => d === 'klant' ? 'Klant' : d === 'gezamenlijk' ? 'Gezamenlijk' : 'Ozvolt'
  return `
    <div class="uo">
      <div class="sec-title">Werkafspraken — wie doet wat</div>
      <div class="uo-lijst">
        ${items.map(i => `
        <div class="uo-rij wa-rij">
          <div>
            ${String(i.omschrijving ?? '').trim() ? `<div class="td-omschrijving">${esc(i.omschrijving)}</div>` : ''}
            ${String(i.toelichting ?? '').trim() ? uoTekstHtml(String(i.toelichting)) : ''}
          </div>
          <span class="wa-door wa-door-${i.door === 'klant' || i.door === 'gezamenlijk' ? i.door : 'ozvolt'}">${door(i.door)}</span>
        </div>`).join('')}
      </div>
    </div>`
}

function uoTekstHtml(tekst: string): string {
  const blokken = tekstBlokken(tekst)
  if (blokken.length === 0) return ''
  return `<div class="uo-tekst">${blokken.map(b => b.type === 'lijst'
    ? `<ul>${b.items.map(t => `<li>${esc(t)}</li>`).join('')}</ul>`
    : `<p>${b.regels.map(esc).join('<br>')}</p>`).join('')}</div>`
}

/** Secties "Opties" en "Uitgangspunten" — informatief, tellen niet mee in het totaal. Leeg = ''. */
function uoSectieHtml(items: UoItem[], btwPct: number): string {
  const opties = items.filter(i => i.soort === 'optie')
  const uitgangspunten = items.filter(i => i.soort !== 'optie')
  const titel = (item: UoItem) => item.titel ? `<div class="td-omschrijving">${esc(item.titel)}</div>` : ''
  const optiesHtml = opties.length === 0 ? '' : `
    <div class="uo">
      <div class="sec-title">Opties</div>
      <table class="items uo-opties">
        <thead><tr><th>Optie</th><th style="width:26%">Meerprijs</th></tr></thead>
        <tbody>
          ${opties.map(item => `
          <tr>
            <td>${titel(item)}${uoTekstHtml(item.tekst)}</td>
            <td>${item.meerprijs === null
              ? '<div class="uo-klein">Op aanvraag</div>'
              : `<div class="uo-excl">${formatEuro(item.meerprijs)} excl. btw</div>
                 <div class="uo-klein">${formatEuro(meerprijsInclBtw(item.meerprijs, btwPct))} incl. btw</div>
                 <div class="uo-klein">Niet in totaal</div>`}</td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>`
  const uitgangspuntenHtml = uitgangspunten.length === 0 ? '' : `
    <div class="uo">
      <div class="sec-title">Uitgangspunten</div>
      <div class="uo-lijst">
        ${uitgangspunten.map(item => `<div class="uo-rij">${titel(item)}${uoTekstHtml(item.tekst)}</div>`).join('')}
      </div>
    </div>`
  return optiesHtml + uitgangspuntenHtml
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const offerteId = parseId(id)
  if (!offerteId) return NextResponse.json({ error: 'Niet gevonden' }, { status: 404 })

  // Admin mag alles; een klant alleen eigen, verstuurde offertes
  const isAdmin = !!(await requireSession())
  const klantId = isAdmin ? null : await getKlantSessie()
  if (!isAdmin && !klantId) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })

  const rows = await sql`
    SELECT o.*, k.naam AS klant_naam, k.email AS klant_email,
           k.telefoon AS klant_telefoon, k.locatie AS klant_adres
    FROM offertes o
    JOIN klanten k ON k.id = o.klant_id
    WHERE o.id = ${offerteId}
  `
  const o = rows[0]
  if (!o || (!isAdmin && (Number(o.klant_id) !== Number(klantId) || o.status === 'concept'))) {
    return NextResponse.json({ error: 'Niet gevonden' }, { status: 404 })
  }

  // Adresblok: bij zakelijke klant bedrijfsnaam, t.a.v., adres, KvK en btw-nummer (alleen weergave)
  const blok = await haalKlantBlok(o.klant_id, o.klant_naam)

  // Zorg dat regels altijd een array is
  let regels: any[] = []
  if (Array.isArray(o.regels)) regels = o.regels
  else if (typeof o.regels === 'string') { try { regels = JSON.parse(o.regels) } catch {} }
  // Interne velden (product, inkoop, bron 'schouwing') nooit in de klant-PDF
  regels = regels.map(regelVoorKlant)

  // Klant-PDF bevat alleen waar de klant voor betaalt: geen opties/uitgangspunten.
  // ?klant=1 (knop in het klantportaal) geeft de klantversie, ook als de beheerder meekijkt.
  const klantVersie = !isAdmin || req.nextUrl.searchParams.get('klant') === '1'
  const uoItems = klantVersie ? [] : parseUoItems(o.uo_items)

  const korting = Number(o.korting_pct ?? 0)
  const btwPct = Number(o.btw_pct ?? 21)
  const totalen = berekenTotalen(regels, korting, btwPct)

  const siteUrl = process.env.SITE_URL ?? BEDRIJF_INFO.portaal
  const voorwaardenUrl = `${siteUrl.replace(/\/$/, '')}/voorwaarden`
  const offerteNr = `OZVT-${String(o.offertenummer).padStart(4, '0')}`
  const datum = formatDatumLang(o.datum)
  const geldigheidLabel = o.geldig_tot
    ? formatDatumLang(o.geldig_tot)
    : '30 dagen na offertedatum'

  const statusLabel: Record<string, string> = {
    concept: 'Concept', gestuurd: 'Verstuurd',
    geaccepteerd: '✓ Akkoord', verlopen: 'Verlopen', geweigerd: 'Afgewezen',
  }

  // Betaalplan zoals de klant het ook op de online offerte ziet
  const [termijn1, termijn2] = betaalplanTermijnen(totalen.inclBtw)
  const betaalplanHtml = totalen.inclBtw <= 0 ? '' : `
    <div class="plan">
      <div class="plan-title">Betaling</div>
      ${o.betaling_50_50 ? `
      <div class="plan-row"><span>50% bij start (voorschotfactuur)</span><span class="v">${formatEuro(termijn1)}</span></div>
      <div class="plan-row"><span>50% na oplevering (eindfactuur)</span><span class="v">${formatEuro(termijn2)}</span></div>` : `
      <div class="plan-row"><span>Betaling na oplevering (u ontvangt de factuur na oplevering)</span><span class="v">${formatEuro(totalen.inclBtw)}</span></div>`}
      <div class="plan-note">Bedragen incl. ${btwPct}% btw.</div>
    </div>`

  const html = `<!DOCTYPE html>
<html lang="nl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Offerte ${offerteNr}</title>
<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet">
<style>
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  :root {
    --navy:   #1d2f4c;
    --navy2:  #162440;
    --blue:   #4c7191;
    --slate:  #374151;
    --light:  #f0f4f8;
    --muted:  #64748b;
    --border: #d0dce8;
    --white:  #ffffff;
  }
  body {
    font-family: 'Poppins', -apple-system, BlinkMacSystemFont, sans-serif;
    color: var(--navy); background: #fff;
    font-size: 13px; line-height: 1.6;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  .page { width: 210mm; min-height: 297mm; margin: 0 auto; }

  /* HEADER */
  .header {
    background: var(--navy); color: #fff;
    padding: 0;
    display: grid; grid-template-columns: 1fr auto;
  }
  .header-left { padding: 36px 44px 32px; }
  .header-right {
    background: var(--navy2);
    padding: 36px 44px 32px;
    text-align: right;
    display: flex; flex-direction: column; justify-content: space-between;
    min-width: 200px;
  }

  .logo-img { height: 52px; width: auto; object-fit: contain; display: block; margin-bottom: 20px; }
  .company-info { font-size: 11px; color: rgba(255,255,255,.5); line-height: 1.9; }
  .company-info strong { color: rgba(255,255,255,.8); font-weight: 600; }

  .doc-label { font-size: 10px; font-weight: 700; letter-spacing: .2em; text-transform: uppercase; color: rgba(255,255,255,.45); margin-bottom: 4px; }
  .doc-type { font-size: 28px; font-weight: 800; color: #fff; line-height: 1; letter-spacing: -.5px; }
  .doc-nr { font-size: 14px; font-weight: 600; color: rgba(255,255,255,.6); margin-top: 6px; letter-spacing: .5px; }
  .doc-status {
    display: inline-block; padding: 4px 12px; border-radius: 6px;
    font-size: 10px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase;
    background: rgba(255,255,255,.12); color: rgba(255,255,255,.85);
    border: 1px solid rgba(255,255,255,.18); margin-top: 10px; align-self: flex-end;
  }

  /* BLAUWE STREEP */
  .stripe { height: 4px; background: var(--blue); }

  /* BODY */
  .body { padding: 40px 44px 44px; }

  /* INFO KAARTEN */
  .info-row { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 36px; }
  .info-card { background: var(--light); border-radius: 10px; padding: 20px 22px; }
  .info-card-label {
    font-size: 9px; font-weight: 700; letter-spacing: .18em; text-transform: uppercase;
    color: var(--blue); margin-bottom: 10px;
  }
  .info-card h3 { font-size: 15px; font-weight: 700; color: var(--navy); margin-bottom: 4px; }
  .info-card p { font-size: 12px; color: var(--muted); line-height: 1.9; }
  .meta-list { display: flex; flex-direction: column; gap: 4px; }
  .meta-row { display: flex; gap: 0; font-size: 12px; }
  .meta-k { color: var(--muted); min-width: 110px; }
  .meta-v { font-weight: 600; color: var(--navy); }

  /* SECTIE TITEL */
  .sec-title {
    font-size: 9px; font-weight: 700; letter-spacing: .18em; text-transform: uppercase;
    color: var(--blue); margin-bottom: 14px;
    display: flex; align-items: center; gap: 10px;
  }
  .sec-title::after { content: ''; flex: 1; height: 1px; background: var(--border); }

  /* TABEL */
  table.items { width: 100%; border-collapse: collapse; }
  table.items thead tr { background: var(--navy); }
  table.items thead th {
    padding: 10px 14px; text-align: left;
    font-size: 9px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase;
    color: rgba(255,255,255,.65);
  }
  table.items thead th:not(:first-child) { text-align: right; }
  table.items tbody tr { border-bottom: 1px solid var(--border); }
  table.items tbody tr:last-child { border-bottom: 2px solid var(--border); }
  table.items tbody tr:nth-child(even) { background: #f8fafc; }
  table.items tbody td { padding: 11px 14px; vertical-align: top; }
  table.items tbody td:not(:first-child) { text-align: right; font-size: 12.5px; }
  .td-omschrijving { font-weight: 600; color: var(--navy); font-size: 13px; }
  .td-beschrijving { font-size: 11px; color: var(--muted); margin-top: 2px; font-weight: 400; white-space: pre-wrap; }

  /* TOTALEN */
  .totals-wrap { display: flex; justify-content: flex-end; margin-top: 18px; }
  .totals-box { width: 290px; }
  .tot-row { display: flex; justify-content: space-between; padding: 5px 0; font-size: 12.5px; border-bottom: 1px solid var(--border); }
  .tot-row:last-child { border-bottom: none; }
  .tot-row .l { color: var(--muted); }
  .tot-row .v { font-weight: 600; }
  .tot-row.korting .v { color: #15803d; }
  .tot-final { background: var(--navy); border-radius: 10px; padding: 13px 18px; margin-top: 8px; display: flex; justify-content: space-between; align-items: center; }
  .tot-final .l { color: rgba(255,255,255,.65); font-size: 13px; font-weight: 600; }
  .tot-final .v { color: #fff; font-size: 22px; font-weight: 800; }

  /* UITGANGSPUNTEN & OPTIES */
  .uo { margin-top: 32px; }
  table.uo-opties tbody tr { page-break-inside: avoid; break-inside: avoid; }
  table.uo-opties tbody td:not(:first-child) { white-space: nowrap; }
  .uo-excl { font-weight: 600; color: var(--navy); font-size: 12.5px; }
  .uo-klein { font-size: 11px; color: var(--muted); margin-top: 2px; }
  .uo-lijst { border: 1px solid var(--border); border-radius: 4px; background: #fff; }
  .uo-rij { padding: 11px 14px; border-bottom: 1px solid var(--border); page-break-inside: avoid; break-inside: avoid; }
  .uo-rij:last-child { border-bottom: none; }
  .uo-tekst { font-size: 11px; color: var(--muted); line-height: 1.6; margin-top: 2px; }
  .uo-tekst p + p, .uo-tekst p + ul, .uo-tekst ul + p, .uo-tekst ul + ul { margin-top: 5px; }
  .uo-tekst ul { list-style: none; }
  .uo-tekst li { position: relative; padding-left: 13px; line-height: 1.5; margin: 2px 0; }
  .uo-tekst li::before { content: ''; position: absolute; left: 2px; top: .6em; width: 4.5px; height: 4.5px; border-radius: 50%; background: var(--navy); }

  /* WERKAFSPRAKEN */
  .wa-rij { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; }
  .wa-door { flex-shrink: 0; font-size: 9px; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; padding: 3px 9px; border-radius: 999px; background: #dbeafe; color: #1d4ed8; }
  .wa-door-klant { background: #fef9c3; color: #92400e; }
  .wa-door-gezamenlijk { background: #e2e8f0; color: var(--slate); }

  /* VOORWAARDEN */
  .voorwaarden { margin-top: 24px; font-size: 10.5px; color: var(--muted); line-height: 1.6; page-break-inside: avoid; }
  .voorwaarden a { color: var(--navy); font-weight: 600; text-decoration: underline; word-break: break-all; }

  /* BETAALPLAN */
  .plan { margin-top: 22px; border: 1px solid var(--border); border-radius: 10px; overflow: hidden; page-break-inside: avoid; }
  .plan-title { font-size: 9px; font-weight: 700; letter-spacing: .15em; text-transform: uppercase; color: var(--muted); padding: 10px 16px 6px; }
  .plan-row { display: flex; justify-content: space-between; gap: 12px; padding: 7px 16px; font-size: 12px; border-top: 1px solid var(--border); }
  .plan-row .v { font-weight: 700; white-space: nowrap; }
  .plan-note { font-size: 10px; color: var(--muted); padding: 6px 16px 10px; border-top: 1px solid var(--border); }

  /* AKKOORD */
  .akkoord { margin-top: 28px; border: 1.5px dashed var(--border); border-radius: 10px; padding: 20px 22px; }
  .akkoord-title { font-size: 9px; font-weight: 700; letter-spacing: .15em; text-transform: uppercase; color: var(--muted); margin-bottom: 8px; }
  .akkoord p { font-size: 11.5px; color: var(--muted); line-height: 1.75; }
  .sign-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 32px; margin-top: 24px; }
  .sign-line { border-bottom: 1.5px solid #b0bec5; padding-bottom: 2px; }
  .sign-lbl { font-size: 10px; color: var(--muted); margin-top: 4px; }

  /* FOOTER */
  .footer { background: var(--light); border-top: 1px solid var(--border); padding: 18px 44px; display: flex; justify-content: space-between; align-items: center; margin-top: 40px; }
  .footer p { font-size: 10.5px; color: var(--muted); }

  /* PRINT BAR */
  .printbar { position: fixed; top: 0; left: 0; right: 0; background: var(--navy); z-index: 999; padding: 10px 24px; display: flex; justify-content: space-between; align-items: center; box-shadow: 0 2px 12px rgba(0,0,0,.25); }
  .printbar-info { color: rgba(255,255,255,.65); font-size: 13px; }
  .printbar-btns { display: flex; gap: 8px; }
  .btn-p { background: var(--slate); color: #fff; border: none; padding: 8px 20px; border-radius: 7px; font-size: 13px; font-weight: 700; cursor: pointer; font-family: inherit; }
  .btn-x { background: rgba(255,255,255,.1); color: #fff; border: none; padding: 8px 14px; border-radius: 7px; font-size: 13px; cursor: pointer; font-family: inherit; }

  @media print {
    .printbar { display: none !important; }
    body { padding-top: 0 !important; }
    .page { width: 100%; }
  }
  body { padding-top: 52px; }

  /* Telefoon: het A4-blad (794 px) als geheel verkleinen tot schermbreedte; afdrukken/PDF blijft A4 */
  @media screen {
    .page { zoom: var(--schaal, 1); }
  }
  @media screen and (max-width: 820px) {
    body { overflow-x: hidden; }
    .printbar { padding: 8px 12px; gap: 8px; }
    .printbar-info { font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
    .btn-p { padding: 7px 12px; font-size: 12px; white-space: nowrap; }
  }
</style>
<script>
  (function () {
    function schaal() {
      var b = window.innerWidth || document.documentElement.clientWidth;
      var s = b < 794 ? Math.max(b / 794, 0.3) : 1;
      document.documentElement.style.setProperty('--schaal', String(s));
    }
    schaal();
    window.addEventListener('resize', schaal);
  })();
</script>
</head>
<body>

<div class="printbar">
  <span class="printbar-info">Werkvoorstel ${offerteNr} — ${esc(o.klant_naam)}</span>
  <div class="printbar-btns">
    <button class="btn-p" onclick="window.print()">🖨 Afdrukken / PDF opslaan</button>
    <button class="btn-x" onclick="window.close()">✕</button>
  </div>
</div>

<div class="page">

  <div class="header">
    <div class="header-left">
      <img class="logo-img" src="https://portaal.ozvoltelektro.nl/logo-wit-site.png?v=3" alt="Ozvolt Elektrotechniek" onerror="this.style.display='none';this.nextElementSibling.style.display='block'">
      <div style="display:none;font-size:22px;font-weight:900;color:#fff;margin-bottom:20px;">Ozvolt</div>
      <div class="company-info">
        <strong>Ozvolt Elektrotechniek</strong><br>
        KVK 99837366<br>
        ${ibanAanwezig() ? `IBAN: ${ibanLeesbaar()}<br>` : ''}
        financien@ozvoltelektro.nl
      </div>
    </div>
    <div class="header-right">
      <div>
        <div class="doc-type">Werkvoorstel</div>
      </div>
      <div class="doc-status">${esc(statusLabel[o.status] ?? o.status)}</div>
    </div>
  </div>
  <div class="stripe"></div>

  <div class="body">

    <div class="info-row">
      <div class="info-card">
        <div class="info-card-label">Offerte voor</div>
        <h3>${esc(blok.naam || o.klant_naam)}</h3>
        <p>
          ${blok.tav ? `t.a.v. ${esc(blok.tav)}<br>` : ''}
          ${blok.adresRegels.map(r => esc(r) + '<br>').join('')}
          ${blok.kvk ? `KvK ${esc(blok.kvk)}<br>` : ''}
          ${blok.btw ? `Btw ${esc(blok.btw)}<br>` : ''}
          ${o.klant_email ? esc(o.klant_email) + '<br>' : ''}
          ${o.klant_telefoon ? esc(o.klant_telefoon) : ''}
        </p>
      </div>
      <div class="info-card">
        <div class="info-card-label">Offertegegevens</div>
        <div class="meta-list">
          <div class="meta-row"><span class="meta-k">Nummer</span><span class="meta-v">${offerteNr}</span></div>
          <div class="meta-row"><span class="meta-k">Datum</span><span class="meta-v">${datum}</span></div>
          <div class="meta-row"><span class="meta-k">Geldig tot</span><span class="meta-v">${geldigheidLabel}</span></div>
        </div>
      </div>
    </div>

    <div class="sec-title">Werkzaamheden &amp; materialen</div>

    <table class="items">
      <thead>
        <tr>
          <th style="width:50%">Omschrijving</th>
          <th style="width:9%">Aantal</th>
          <th style="width:14%">Stukprijs</th>
          <th style="width:8%">BTW</th>
          <th style="width:14%">Totaal</th>
        </tr>
      </thead>
      <tbody>
        ${regels.length === 0 ? `
          <tr><td colspan="5" style="text-align:center;color:#94a3b8;padding:24px;font-style:italic;font-size:12px;">
            Sla de offerte op om de regels te zien in de PDF.
          </td></tr>
        ` : regels.map((r: any) => `
          <tr>
            <td>
              <div class="td-omschrijving">${r.omschrijving ? esc(r.omschrijving) : '—'}</div>
              ${r.beschrijving ? `<div class="td-beschrijving">${esc(r.beschrijving)}</div>` : ''}
            </td>
            <td>${Number(r.aantal).toLocaleString('nl-NL', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</td>
            <td>${formatEuro(Number(r.prijs))}</td>
            <td>${esc(r.btw ?? btwPct)}%</td>
            <td style="font-weight:700;">${formatEuro(Number(r.aantal) * Number(r.prijs))}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>

    <div class="totals-wrap">
      <div class="totals-box">
        <div class="tot-row"><span class="l">${blok.zakelijk && totalen.korting <= 0 ? '<b>Totaal ex. BTW</b>' : 'Subtotaal (ex. BTW)'}</span><span class="v">${blok.zakelijk && totalen.korting <= 0 ? `<b>${formatEuro(totalen.subtotaal)}</b>` : formatEuro(totalen.subtotaal)}</span></div>
        ${totalen.korting > 0 ? `<div class="tot-row korting"><span class="l">Korting</span><span class="v">− ${formatEuro(totalen.korting)}</span></div>` : ''}
        ${blok.zakelijk && totalen.korting > 0 ? `<div class="tot-row"><span class="l"><b>Totaal ex. BTW</b></span><span class="v"><b>${formatEuro(totalen.naTotaal)}</b></span></div>` : ''}
        <div class="tot-row"><span class="l">BTW ${btwPct}%</span><span class="v">${formatEuro(totalen.btw)}</span></div>
        <div class="tot-final"><span class="l">Te betalen incl. BTW</span><span class="v">${formatEuro(totalen.inclBtw)}</span></div>
      </div>
    </div>

    ${betaalplanHtml}

    ${uoSectieHtml(uoItems, btwPct)}

    ${werkafsprakenHtml(o.wa_items)}

    <div class="voorwaarden">
      Op deze offerte en de uitvoering zijn onze algemene voorwaarden (versie ${esc(VERSIE_TEKSTEN)}) van toepassing:
      <a href="${voorwaardenUrl}">${esc(voorwaardenUrl.replace(/^https?:\/\//, ''))}</a>.
      U ontvangt ze op verzoek ook kosteloos per e-mail.
    </div>

    ${o.accepted_at ? `
    <div class="akkoord">
      <div class="akkoord-title">Akkoordverklaring</div>
      <div style="color: #16a34a; font-size: 12px; font-weight: 600;">✓ Digitaal geaccepteerd door ${esc(o.accepted_name ?? '')} op ${formatDatumTijd(o.accepted_at)}</div>
    </div>` : ''}

  </div>

  <div class="footer">
    <p><strong style="color:var(--navy)">Ozvolt Elektrotechniek</strong> · KVK 99837366 · financien@ozvoltelektro.nl</p>
  </div>

</div>
</body>
</html>`

  return new NextResponse(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
}
