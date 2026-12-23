import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { berekenTotalen, formatEuro } from '@/lib/utils'
import { requireSession } from '@/lib/session'
import { getKlantSessie } from '@/lib/klant-sessie'
import { parseId } from '@/lib/validatie'
import { BEDRIJF, betaalQrSvg, ibanAanwezig, ibanLeesbaar, linkQrSvg } from '@/lib/betalen'
import { ensureBetaalKolommen, betaalLinkVoorFactuur } from '@/lib/betaalprovider'
import { haalKlantBlok } from '@/lib/klant-gegevens'
import { escapeHtml as esc } from '@/lib/tekst'
import { formatDatumLang } from '@/lib/tijd'

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const factuurId = parseId(id)
  if (!factuurId) return NextResponse.json({ error: 'Niet gevonden' }, { status: 404 })

  // Admin mag alles; een klant alleen eigen, verstuurde facturen
  const isAdmin = !!(await requireSession())
  const klantId = isAdmin ? null : await getKlantSessie()
  if (!isAdmin && !klantId) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })

  await ensureBetaalKolommen()
  const rows = await sql`
    SELECT f.*, k.naam AS klant_naam, k.email AS klant_email,
           k.telefoon AS klant_telefoon, k.locatie AS klant_adres
    FROM facturen f
    JOIN klanten k ON k.id = f.klant_id
    WHERE f.id = ${factuurId}
  `
  const f = rows[0]
  if (!f || (!isAdmin && (Number(f.klant_id) !== Number(klantId) || f.status === 'concept' || f.status === 'vervallen' || !f.factuurnummer))) {
    return NextResponse.json({ error: 'Niet gevonden' }, { status: 404 })
  }
  // Concept heeft nog geen nummer; creditnota: "Creditnota bij factuur F26xxx"
  const nummer: string = f.factuurnummer ?? 'Concept'
  const credit = f.soort === 'credit'
  const creditBij: string | null = credit && f.gecrediteerd_factuur_id
    ? (await sql`SELECT factuurnummer FROM facturen WHERE id = ${f.gecrediteerd_factuur_id}`)[0]?.factuurnummer ?? null
    : null
  const docType = credit ? 'Creditnota' : 'Factuur'

  // Adresblok: bij zakelijke klant bedrijfsnaam, t.a.v., adres, KvK en btw-nummer (alleen weergave)
  const blok = await haalKlantBlok(f.klant_id, f.klant_naam)

  let regels: any[] = []
  if (Array.isArray(f.regels)) regels = f.regels
  else if (typeof f.regels === 'string') { try { regels = JSON.parse(f.regels) } catch {} }

  const btwPct = Number(f.btw_pct ?? 21)
  const totalen = berekenTotalen(regels, 0, btwPct)

  const vervalDatum = new Date(f.factuurdatum)
  vervalDatum.setDate(vervalDatum.getDate() + (Number(f.betalingstermijn) || 14))
  const teLaat = f.status !== 'betaald' && vervalDatum < new Date()
  // QR voor directe overschrijving (EPC-QR, scanbaar met de meeste bank-apps)
  const metIban = ibanAanwezig() && !credit && f.status !== 'vervallen'
  // Tikkie als eerste betaaloptie (alleen een geldige link voor een openstaande factuur)
  const betaallink = credit || f.status === 'vervallen' || !f.factuurnummer ? null : await betaalLinkVoorFactuur(f)
  const tikkieUrl = betaallink?.url ?? null
  const rabo = betaallink?.soort === 'rabo'
  const linkNaam = rabo ? 'iDEAL | Wero' : 'Tikkie'
  // Eén QR-code: met Tikkie alleen die van Tikkie, anders de bank-QR
  const betaalQr = metIban && f.status !== 'betaald' && !tikkieUrl ? await betaalQrSvg(Math.round(totalen.inclBtw * 100) / 100, nummer) : null
  const tikkieQr = tikkieUrl ? await linkQrSvg(tikkieUrl).catch(() => null) : null

  const html = `<!DOCTYPE html>
<html lang="nl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${docType} ${esc(nummer)}</title>
<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet">
<style>
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  :root {
    --navy: #1d2f4c; --navy2: #162440; --blue: #4c7191;
    --slate: #374151; --light: #f0f4f8; --muted: #64748b;
    --border: #d0dce8; --green: #15803d; --red: #dc2626;
  }
  body {
    font-family: 'Poppins', -apple-system, sans-serif;
    color: var(--navy); background: #fff;
    font-size: 13px; line-height: 1.6;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  .page { width: 210mm; min-height: 297mm; margin: 0 auto; }

  .header { background: var(--navy); color: #fff; padding: 0; display: grid; grid-template-columns: 1fr auto; }
  .header-left { padding: 36px 44px 32px; }
  .header-right { background: var(--navy2); padding: 36px 44px 32px; text-align: right; display: flex; flex-direction: column; justify-content: space-between; min-width: 200px; }

  .logo-img { height: 52px; width: auto; object-fit: contain; display: block; margin-bottom: 20px; }
  .company-info { font-size: 11px; color: rgba(255,255,255,.5); line-height: 1.9; }
  .company-info strong { color: rgba(255,255,255,.8); font-weight: 600; }

  .doc-label { font-size: 10px; font-weight: 700; letter-spacing: .2em; text-transform: uppercase; color: rgba(255,255,255,.45); margin-bottom: 4px; }
  .doc-type { font-size: 28px; font-weight: 800; color: #fff; line-height: 1; letter-spacing: -.5px; }
  .doc-nr { font-size: 14px; font-weight: 600; color: rgba(255,255,255,.6); margin-top: 6px; letter-spacing: .5px; }
  .doc-status { display: inline-block; padding: 4px 12px; border-radius: 6px; font-size: 10px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; margin-top: 10px; align-self: flex-end; }
  .status-betaald { background: rgba(21,128,61,.25); color: #86efac; border: 1px solid rgba(21,128,61,.3); }
  .status-open    { background: rgba(255,255,255,.12); color: rgba(255,255,255,.85); border: 1px solid rgba(255,255,255,.18); }
  .status-laat    { background: rgba(220,38,38,.25); color: #fca5a5; border: 1px solid rgba(220,38,38,.3); }

  .stripe { height: 4px; background: var(--blue); }
  .body { padding: 40px 44px 44px; }

  .info-row { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 36px; }
  .info-card { background: var(--light); border-radius: 10px; padding: 20px 22px; }
  .info-card-label { font-size: 9px; font-weight: 700; letter-spacing: .18em; text-transform: uppercase; color: var(--blue); margin-bottom: 10px; }
  .info-card h3 { font-size: 15px; font-weight: 700; color: var(--navy); margin-bottom: 4px; }
  .info-card p { font-size: 12px; color: var(--muted); line-height: 1.9; }
  .meta-row { display: flex; font-size: 12px; margin-bottom: 4px; }
  .meta-k { color: var(--muted); min-width: 130px; }
  .meta-v { font-weight: 600; color: var(--navy); }
  .meta-v.laat { color: var(--red); }

  .sec-title { font-size: 9px; font-weight: 700; letter-spacing: .18em; text-transform: uppercase; color: var(--blue); margin-bottom: 14px; display: flex; align-items: center; gap: 10px; }
  .sec-title::after { content: ''; flex: 1; height: 1px; background: var(--border); }

  table.items { width: 100%; border-collapse: collapse; }
  table.items thead tr { background: var(--navy); }
  table.items thead th { padding: 10px 14px; text-align: left; font-size: 9px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: rgba(255,255,255,.65); }
  table.items thead th:not(:first-child) { text-align: right; }
  table.items tbody tr { border-bottom: 1px solid var(--border); }
  table.items tbody tr:last-child { border-bottom: 2px solid var(--border); }
  table.items tbody tr:nth-child(even) { background: #f8fafc; }
  table.items tbody td { padding: 11px 14px; vertical-align: top; }
  table.items tbody td:not(:first-child) { text-align: right; font-size: 12.5px; }
  .td-omschrijving { font-weight: 600; color: var(--navy); font-size: 13px; }
  .td-beschrijving { font-size: 11px; color: var(--muted); margin-top: 2px; white-space: pre-wrap; }

  .totals-wrap { display: flex; justify-content: flex-end; margin-top: 18px; }
  .totals-box { width: 290px; }
  .tot-row { display: flex; justify-content: space-between; padding: 5px 0; font-size: 12.5px; border-bottom: 1px solid var(--border); }
  .tot-row:last-child { border-bottom: none; }
  .tot-row .l { color: var(--muted); }
  .tot-row .v { font-weight: 600; }
  .tot-final { background: var(--navy); border-radius: 10px; padding: 13px 18px; margin-top: 8px; display: flex; justify-content: space-between; align-items: center; }
  .tot-final .l { color: rgba(255,255,255,.65); font-size: 13px; font-weight: 600; }
  .tot-final .v { color: #fff; font-size: 22px; font-weight: 800; }

  .betaal-qr { width: 104px; text-align: center; margin-left: 18px; }
  .betaal-qr svg { width: 104px; height: 104px; background: #fff; border-radius: 6px; }
  .betaal-qr .qr-t { font-size: 8.5px; color: var(--muted); margin-top: 3px; line-height: 1.3; }
  .betaalbox { margin-top: 28px; background: var(--light); border-radius: 10px; padding: 20px 22px; display: flex; justify-content: space-between; align-items: center; border-left: 4px solid var(--navy); }
  .betaal-left .bl { font-size: 9px; font-weight: 700; letter-spacing: .15em; text-transform: uppercase; color: var(--blue); margin-bottom: 6px; }
  .betaal-left .iban { font-size: 14px; font-weight: 700; color: var(--navy); }
  .betaal-left .iban-sub { font-size: 11px; color: var(--muted); margin-top: 2px; }
  .betaal-right .bl { font-size: 9px; font-weight: 700; letter-spacing: .15em; text-transform: uppercase; color: var(--blue); margin-bottom: 4px; text-align: right; }
  .tikkiebox { border-left-color: #413f80; background: #f1f0f8; }
  .tikkiebox .bl { color: #413f80; }
  .rabobox { border-left-color: #cc0066; background: #fdf0f6; }
  .rabobox .bl { color: #cc0066; }
  .rabobox .tikkie-btn { background: #cc0066 !important; }
  .tikkie-btn { display: inline-block; background: #413f80; color: #fff; text-decoration: none; font-weight: 700; font-size: 14px; padding: 9px 18px; border-radius: 8px; margin: 2px 0 6px; }
  .betaal-amount { font-size: 24px; font-weight: 800; color: var(--navy); }

  .notities { margin-top: 24px; padding: 16px 20px; background: var(--light); border-left: 3px solid var(--blue); border-radius: 8px; }
  .notities-title { font-size: 9px; font-weight: 700; letter-spacing: .15em; text-transform: uppercase; color: var(--blue); margin-bottom: 6px; }
  .notities p { font-size: 12px; color: #374151; line-height: 1.75; white-space: pre-wrap; }

  .footer { background: var(--light); border-top: 1px solid var(--border); padding: 18px 44px; display: flex; justify-content: space-between; align-items: center; margin-top: 40px; }
  .footer p { font-size: 10.5px; color: var(--muted); }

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
</style>
</head>
<body>

<div class="printbar">
  <span class="printbar-info">${credit ? 'Creditnota' : 'Betaalnota'} ${esc(nummer)} — ${esc(f.klant_naam)}</span>
  <div class="printbar-btns">
    <button class="btn-p" onclick="window.print()">🖨 Afdrukken / PDF opslaan</button>
    <button class="btn-x" onclick="window.close()">✕</button>
  </div>
</div>

<div class="page">

  <div class="header">
    <div class="header-left">
      <img class="logo-img" src="https://portaal.ozvoltelektro.nl/logo-wit-site.png?v=3" alt="Ozvolt" onerror="this.style.display='none'">
      <div class="company-info">
        <strong>Ozvolt Elektrotechniek</strong><br>
        KVK 99837366 · BTW NL005413208B33
      </div>
    </div>
    <div class="header-right">
      <div>
        <div class="doc-type">${docType}</div>
        <div class="doc-nr">${esc(nummer)}</div>
      </div>
    </div>
  </div>
  <div class="stripe"></div>

  <div class="body">

    <div class="info-row">
      <div class="info-card">
        <div class="info-card-label">Factuur aan</div>
        <h3>${esc(blok.naam || f.klant_naam)}</h3>
        <p>
          ${blok.tav ? `t.a.v. ${esc(blok.tav)}<br>` : ''}
          ${blok.adresRegels.map(r => esc(r) + '<br>').join('')}
          ${blok.kvk ? `KvK ${esc(blok.kvk)}<br>` : ''}
          ${blok.btw ? `Btw ${esc(blok.btw)}<br>` : ''}
          ${f.klant_email ? esc(f.klant_email) + '<br>' : ''}
          ${f.klant_telefoon ? esc(f.klant_telefoon) : ''}
        </p>
      </div>
      <div class="info-card">
        <div class="info-card-label">Factuurgegevens</div>
        <div class="meta-row"><span class="meta-k">${credit ? 'Creditnota' : 'Factuurnummer'}</span><span class="meta-v">${esc(nummer)}</span></div>
        ${creditBij ? `<div class="meta-row"><span class="meta-k">Bij factuur</span><span class="meta-v">${esc(creditBij)}</span></div>` : ''}
        ${f.status === 'vervallen' ? `<div class="meta-row"><span class="meta-k">Status</span><span class="meta-v laat">Vervallen</span></div>` : ''}
        <div class="meta-row"><span class="meta-k">Factuurdatum</span><span class="meta-v">${formatDatumLang(f.factuurdatum)}</span></div>
        <div class="meta-row"><span class="meta-k">Vervaldatum</span><span class="meta-v${teLaat ? ' laat' : ''}">${formatDatumLang(vervalDatum)}</span></div>
        <div class="meta-row"><span class="meta-k">Betalingstermijn</span><span class="meta-v">${esc(f.betalingstermijn ?? 14)} dagen</span></div>
      </div>
    </div>

    <div class="sec-title">${creditBij ? `Creditnota bij factuur ${esc(creditBij)}` : 'Gefactureerde werkzaamheden'}</div>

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
            Sla de factuur op om de regels te zien in de PDF.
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
        <div class="tot-row"><span class="l">${blok.zakelijk ? '<b>Totaal ex. BTW</b>' : 'Subtotaal (ex. BTW)'}</span><span class="v">${formatEuro(totalen.subtotaal)}</span></div>
        <div class="tot-row"><span class="l">BTW ${btwPct}%</span><span class="v">${formatEuro(totalen.btw)}</span></div>
        <div class="tot-final"><span class="l">${credit ? 'Totaal incl. BTW' : 'Te betalen incl. BTW'}</span><span class="v">${formatEuro(totalen.inclBtw)}</span></div>
      </div>
    </div>


    ${tikkieUrl ? `
    <div class="betaalbox tikkiebox${rabo ? ' rabobox' : ''}">
      <div class="betaal-left">
        <div class="bl" style="display:flex;align-items:center;gap:8px;">${rabo ? '' : '<img src="https://portaal.ozvoltelektro.nl/tikkie-logo.png" alt="Tikkie" style="width:26px;height:26px;"> '}${rabo ? 'Betalen met iDEAL | Wero' : 'Betaal met Tikkie'}</div>
        <a class="tikkie-btn" href="${tikkieUrl}" target="_blank" rel="noopener noreferrer">${rabo ? 'Betalen met iDEAL | Wero' : 'Betaal met Tikkie'} — ${formatEuro(totalen.inclBtw)}</a>
        <div class="iban-sub" style="word-break:break-all;">${esc(tikkieUrl)}</div>
      </div>
      ${tikkieQr ? `<div class="betaal-qr">${tikkieQr}<div class="qr-t">Scan om te betalen met ${linkNaam}</div></div>` : ''}
    </div>` : ''}

    ${credit ? `<div class="betaalbox"><div class="betaal-left"><div class="bl">Creditnota bij factuur ${esc(creditBij ?? '')}</div><div class="iban-sub">U hoeft niets te betalen. Is de factuur al betaald, dan storten wij het bedrag terug.</div></div></div>` : ''}

    ${metIban ? `<div class="betaalbox">
      <div class="betaal-left">
        <div class="bl">${tikkieUrl ? 'Of via bankoverschrijving' : 'Betaalgegevens'}</div>
        <div class="iban">IBAN: ${ibanLeesbaar()}</div>
        <div class="iban-sub">t.n.v. ${BEDRIJF.naam} &nbsp;·&nbsp; Kenmerk: ${esc(nummer)}</div>
      </div>
      <div class="betaal-right">
        <div class="bl">Te betalen</div>
        <div class="betaal-amount">${formatEuro(totalen.inclBtw)}</div>
      </div>
      ${betaalQr ? `<div class="betaal-qr">${betaalQr}<div class="qr-t">Scan met uw bank-app</div></div>` : ''}
    </div>` : ''}

  </div>

  <div class="footer">
    <p><strong style="color:var(--navy)">Ozvolt Elektrotechniek</strong> · KVK 99837366 · BTW NL005413208B33 · financien@ozvoltelektro.nl</p>
    <p>${esc(nummer)}</p>
  </div>

</div>
</body>
</html>`

  return new NextResponse(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
}
