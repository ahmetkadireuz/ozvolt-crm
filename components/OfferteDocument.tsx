import { OPENBARE_PAGINAS, bedrijfAdres } from '@/lib/bedrijf'
import type { ReactNode } from 'react'
import type { OfferteBetaling } from '@/lib/offerte-betalen'
import { berekenTotalen, betaalplanTermijnen, formatEuro } from '@/lib/utils'
import { maakKlantBlok, type KlantBlok } from '@/lib/klant-zakelijk'
import Icon from '@/components/Icon'
import OfferteTekenBalk from '@/components/OfferteTekenBalk'
import OzvoltLogo from '@/components/OzvoltLogo'
import { BEDRIJF, ibanLeesbaar } from '@/lib/betalen'
import UitgangspuntenOptiesWeergave from '@/components/UitgangspuntenOptiesWeergave'
import { parseUoItems } from '@/lib/uitgangspunten'
import ToelichtingTekst from '@/components/ToelichtingTekst'
import { BATTERIJ_INBEGREPEN, BatterijStappen, Hoofdstuk, Punt } from '@/components/OfferteDelen'
import {
  OD_BATTERIJ_CSS, BatterijInbegrepen, BatterijNetto, HfdNoodstroom, HfdSituatie, HfdSpecificaties, HfdSysteem, HfdVerdienen,
  heeftSpecs, noodstroomLabel, omslagFoto, systeemTekst,
} from '@/components/OfferteBatterij'
import {
  batterijIngevuld, berekenRekenvoorbeeld, berekenSysteem, fmtGetal, fmtKwh, leesBatterij, nettoInvestering,
} from '@/lib/thuisbatterij'
import { HfdLaadpaal, laadvermogen } from '@/components/OfferteLaadpaal'
import { laadpaalNaam, laadpaalOmslag, leesLaadpaal } from '@/lib/laadpaal'

// Offerte zoals de klant hem ziet. Gedeeld door de publieke link (/offerte/<token>)
// en het klantportaal (/klant/offerte/<id>), zodat beide er precies hetzelfde uitzien.
// Klassen zijn met od- geprefixt zodat CRM/klantportaal-CSS er niet mee botst.
//
// Opbouw: omslag, genummerde hoofdstukken (alleen als ze inhoud hebben), voet.
// OD_CSS is de gedeelde basis (ook gebruikt door FactuurDocument); OD_OFFERTE_CSS is de
// opmaak van het offertevoorstel zelf, in de huisstijl van de website. De pagina's zetten de
// font (--font-outfit) via lib/offerte-fonts.ts; zonder die variabelen valt de
// tekst terug op de systeemletter.

const SITE = 'https://portaal.ozvoltelektro.nl'
const NAVY = '#1b2d4a'
const GREEN = '#1a7a3c'
const OZVOLT_TEL = '+31644998789'
const OZVOLT_WA = '31644998789'
const OZVOLT_MAIL = 'financien@ozvoltelektro.nl'
const OZVOLT_TEL_LEESBAAR = '06 44 99 87 89'
const VOORWAARDEN_URL = 'https://www.ozvoltelektro.nl/algemene-voorwaarden'
// Huisstijl van ozvoltelektro.nl (zelfde waarden als tailwind.config.ts van de website)
const INK = '#1C2A44'
const DEEP = '#0F1828'
const STEEL = '#52708E'
const SKY = '#9DB8D3'
const ACCENT = '#3E8EDE'
const ACCENT_DONKER = '#2A6FB5'
const ACCENT_LICHT = '#8EC1F0'
const MIST = '#F4F6F9'
const LINE = '#E3E8EE'

export const OD_CSS = `
          .od, .od *, .od *::before, .od *::after { box-sizing: border-box; margin: 0; padding: 0; }
          .od { font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #0f172a; font-size: 14px; line-height: normal; -webkit-font-smoothing: antialiased; text-align: left; }
          :where(.od) a { color: inherit; }

          .od-page { max-width: 760px; margin: 0 auto; padding: 28px 16px 64px; }
          .od-doc { background: #fff; border-radius: 16px; box-shadow: 0 1px 2px rgba(15,23,42,.05), 0 10px 40px rgba(15,23,42,.08); overflow: hidden; }

          /* Header */
          .od-doc-header { background: ${NAVY}; border-top: 5px solid ${GREEN}; padding: 26px 36px; display: flex; justify-content: space-between; align-items: center; gap: 16px; }
          .od-doc-logo { height: 40px; width: auto; display: block; }
          .od-doc-meta { text-align: right; }
          .od-doc-type { font-size: 11px; font-weight: 600; letter-spacing: .14em; text-transform: uppercase; color: rgba(255,255,255,.55); margin-bottom: 4px; }
          .od-doc-nr { font-size: 20px; font-weight: 800; color: #fff; letter-spacing: -.3px; }

          /* Hero */
          .od-hero { padding: 32px 36px 28px; border-bottom: 1px solid #e8edf3; }
          .od-hero-groet { font-size: 22px; font-weight: 800; color: ${NAVY}; letter-spacing: -.4px; margin-bottom: 8px; }
          .od-hero-tekst { font-size: 15px; color: #475569; line-height: 1.65; margin-bottom: 22px; max-width: 560px; }
          .od-hero-kaart { background: #f6f8fb; border: 1px solid #e3e9f1; border-radius: 14px; padding: 20px 22px; display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; }
          .od-hero-label { font-size: 12px; font-weight: 600; color: #64748b; margin-bottom: 2px; }
          .od-hero-bedrag { font-size: 32px; font-weight: 900; color: ${NAVY}; letter-spacing: -1px; font-variant-numeric: tabular-nums; line-height: 1.1; }
          .od-hero-sub { font-size: 12px; color: #64748b; margin-top: 4px; }
          .od-chips { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 14px; }
          .od-chip { display: inline-flex; align-items: center; gap: 6px; background: #fff; border: 1px solid #e3e9f1; border-radius: 999px; padding: 6px 12px; font-size: 12px; color: #475569; }
          .od-chip b { color: #0f172a; font-weight: 600; }
          .od-btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; border-radius: 12px; padding: 15px 24px; font-size: 16px; font-weight: 700; text-decoration: none; border: none; cursor: pointer; font-family: inherit; line-height: 1.2; }
          .od-btn-groen { background: ${GREEN}; color: #fff; box-shadow: 0 4px 14px rgba(26,122,60,.28); }
          .od-btn-licht { background: #fff; color: ${NAVY}; border: 1.5px solid #d6dee9; }
          .od-btn-wa { background: #25d366; color: #fff; }
          .od-btn svg { flex-shrink: 0; }
          .od-status-vervangen { display: inline-flex; align-items: center; gap: 8px; background: #f1f5f9; color: #475569; border: 1px solid #e2e8f0; border-radius: 999px; padding: 10px 16px; font-size: 14px; font-weight: 700; }
          .od-vervangen { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px 18px; font-size: 14px; color: #475569; line-height: 1.6; }
          .od-status-ok { display: inline-flex; align-items: center; gap: 8px; background: #ecfdf3; color: #15803d; border: 1px solid #bbf7d0; border-radius: 999px; padding: 10px 16px; font-size: 14px; font-weight: 700; }
          .od-hero-vragen { margin-top: 16px; font-size: 13px; color: #64748b; }
          .od-hero-vragen a { color: ${NAVY}; font-weight: 600; text-decoration: none; border-bottom: 1px solid #c8d3e1; }

          /* Body */
          .od-doc-body { padding: 32px 36px 36px; }
          .od-sec { font-size: 11px; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: #94a3b8; margin-bottom: 12px; }
          .od-blok { margin-bottom: 32px; }

          /* Gegevens */
          .od-info-row { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
          .od-info-kaart { border: 1px solid #e8edf3; border-radius: 12px; padding: 16px 18px; }
          .od-info-naam { font-size: 15px; font-weight: 700; color: #0f172a; margin-bottom: 4px; }
          .od-info-line { font-size: 13px; color: #475569; line-height: 1.75; word-break: break-word; }
          .od-info-meta-row { display: flex; justify-content: space-between; gap: 12px; font-size: 13px; padding: 3px 0; }
          .od-info-meta-k { color: #94a3b8; }
          .od-info-meta-v { font-weight: 600; color: #0f172a; text-align: right; }

          /* Regels: tabel op desktop, kaartjes op telefoon */
          .od-regels { border: 1px solid #e8edf3; border-radius: 12px; overflow: hidden; }
          .od-regel { display: grid; grid-template-columns: 1fr 70px 110px 110px; gap: 12px; padding: 14px 18px; border-bottom: 1px solid #f1f5f9; align-items: start; }
          .od-regel:last-child { border-bottom: none; }
          .od-regel-kop { background: #f8fafc; border-bottom: 1px solid #e8edf3; padding-top: 10px; padding-bottom: 10px; font-size: 10px; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: #94a3b8; }
          .od-regel .od-r { text-align: right; font-variant-numeric: tabular-nums; }
          .od-regel-titel { font-weight: 600; font-size: 14px; color: #0f172a; }
          .od-regel-sub { font-size: 13px; color: #64748b; margin-top: 3px; line-height: 1.55; white-space: pre-wrap; }
          .od-regel-totaal { font-weight: 700; }
          .od-regel-mobiel { display: none; }

          /* Totalen */
          .od-totals { display: flex; justify-content: flex-end; margin-top: 16px; }
          .od-totals-box { width: 320px; }
          .od-tot-row { display: flex; justify-content: space-between; padding: 7px 2px; font-size: 13px; border-bottom: 1px solid #f1f5f9; }
          .od-tot-l { color: #64748b; }
          .od-tot-v { font-weight: 600; font-variant-numeric: tabular-nums; }
          .od-tot-final { background: ${NAVY}; border-radius: 12px; padding: 14px 18px; margin-top: 10px; display: flex; justify-content: space-between; align-items: center; gap: 12px; }
          .od-tot-final .od-l { color: rgba(255,255,255,.7); font-size: 13px; font-weight: 500; }
          .od-tot-final .od-v { color: #fff; font-size: 22px; font-weight: 800; font-variant-numeric: tabular-nums; letter-spacing: -.5px; }

          /* Opties/uitgangspunten (gedeeld component) in dezelfde stijl */
          .od-doc .uo-wrap { border-radius: 12px; }
          .od-doc .uo-sec { font-size: 11px; }

          /* Betalen */
          .od-pay-btn { display: inline-flex; align-items: center; gap: 8px; background: ${GREEN}; color: #fff; border-radius: 12px; padding: 14px 24px; text-decoration: none; font-weight: 700; font-size: 15px; }
          .od-pay-btn-secondary { background: ${NAVY}; }
          .od-pay-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }

          /* Betaalplan */
          .od-plan { border: 1px solid #e8edf3; border-radius: 12px; overflow: hidden; }
          .od-plan-rij { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; padding: 13px 18px; border-bottom: 1px solid #f1f5f9; font-size: 14px; }
          .od-plan-rij:last-child { border-bottom: none; }
          .od-plan-rij b { font-variant-numeric: tabular-nums; white-space: nowrap; }
          .od-plan-sub { font-size: 12px; color: #64748b; margin-top: 2px; }

          /* Werkafspraken */
          .od-wa-lijst { border: 1px solid #e8edf3; border-radius: 12px; overflow: hidden; }
          .od-wa-item { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; padding: 13px 18px; border-bottom: 1px solid #f1f5f9; }
          .od-wa-item:last-child { border-bottom: none; }
          .od-wa-door { display: inline-flex; align-items: center; font-size: 11px; font-weight: 700; padding: 3px 10px; border-radius: 999px; white-space: nowrap; flex-shrink: 0; }
          .od-wa-door-ozvolt      { background: #e8edf5; color: ${NAVY}; }
          .od-wa-door-klant       { background: #f3f0ff; color: #6d28d9; }
          .od-wa-door-gezamenlijk { background: #f0fdf4; color: #15803d; }

          /* Bijlagen */
          .od-bijlagen-list { display: flex; flex-direction: column; gap: 8px; }
          .od-bijlage-item { display: flex; align-items: center; gap: 10px; padding: 12px 16px; background: #f8fafc; border: 1px solid #e8edf3; border-radius: 12px; text-decoration: none; color: #0f172a; }
          .od-bijlage-icon { font-size: 20px; color: #dc2626; flex-shrink: 0; }
          .od-bijlage-naam { font-size: 14px; font-weight: 600; flex: 1; word-break: break-word; }
          .od-bijlage-type { font-size: 11px; color: #94a3b8; text-transform: uppercase; }

          /* Akkoord */
          .od-akkoord { scroll-margin-top: 16px; }
          .od-sign-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 20px; }

          /* Contact */
          .od-contact { background: #f6f8fb; border: 1px solid #e3e9f1; border-radius: 14px; padding: 20px 22px; display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-top: 28px; }
          .od-contact-titel { font-size: 16px; font-weight: 800; color: ${NAVY}; margin-bottom: 2px; }
          .od-contact-tekst { font-size: 13px; color: #64748b; }
          .od-contact-knoppen { display: flex; gap: 10px; flex-wrap: wrap; }
          .od-contact-knoppen .od-btn { padding: 12px 18px; font-size: 15px; }

          /* Footer */
          .od-doc-footer { background: #f8fafc; border-top: 1px solid #e8edf3; padding: 22px 36px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; }
          .od-footer-brand { font-size: 13px; font-weight: 700; color: #0f172a; }
          .od-footer-details { font-size: 12px; color: #94a3b8; line-height: 1.8; text-align: right; }
          .od-footer-details a { text-decoration: none; }

          @media (max-width: 600px) {
            .od-page { padding: 0 0 40px; }
            .od-doc { border-radius: 0; box-shadow: none; }
            .od-doc-header { padding: 18px 20px; padding-top: max(18px, env(safe-area-inset-top)); }
            .od-doc-logo { height: 32px; }
            .od-doc-nr { font-size: 16px; }
            .od-doc-type { font-size: 10px; }
            .od-hero { padding: 24px 20px 22px; }
            .od-hero-groet { font-size: 20px; }
            .od-hero-tekst { font-size: 15px; }
            .od-hero-kaart { padding: 18px; }
            .od-hero-kaart .od-btn, .od-hero-kaart .od-status-ok, .od-hero-kaart .od-status-vervangen { width: 100%; justify-content: center; }
            .od-hero-bedrag { font-size: 30px; }
            .od-doc-body { padding: 24px 20px 28px; }
            .od-info-row { grid-template-columns: 1fr; gap: 12px; }
            .od-regel { grid-template-columns: 1fr; gap: 0; padding: 14px 16px; }
            .od-regel-kop, .od-regel .od-r { display: none; }
            .od-regel-mobiel { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; margin-top: 8px; font-size: 13px; color: #64748b; font-variant-numeric: tabular-nums; }
            .od-regel-mobiel b { color: #0f172a; font-size: 15px; }
            .od-totals-box { width: 100%; }
            .od-pay-grid { grid-template-columns: 1fr; }
            .od-sign-grid { grid-template-columns: 1fr; gap: 14px; }
            .od-contact { flex-direction: column; align-items: stretch; }
            .od-contact-knoppen .od-btn { flex: 1; }
            .od-doc-footer { flex-direction: column; align-items: flex-start; padding: 20px; padding-bottom: max(20px, env(safe-area-inset-bottom)); }
            .od-footer-details { text-align: left; }
          }
        `

// Opmaak van het offertevoorstel in de huisstijl van ozvoltelektro.nl: donkere omslag met
// tweekleurige kop, hoofdstukken met klein label en tweekleurige kop, ronde knoppen, kaarten
// met ruime afronding en de drie balken uit het logo.
// Breekpunt blijft 600px, gelijk aan OD_CSS (een A4-printpagina is breder en krijgt dus de tabel).
export const OD_OFFERTE_CSS = `
          .od-o { font-family: var(--font-outfit), 'Outfit', system-ui, -apple-system, 'Segoe UI', sans-serif; background: #fff; color: ${INK}; font-size: 16px; line-height: 1.6; overflow-wrap: break-word; }
          .od-wrap { max-width: 1040px; margin: 0 auto; padding: 0 32px; }
          /* Kleine labels: zelfde letter als de rest (Outfit), in hoofdletters met ruime spatiëring */
          .od-mono { font-weight: 600; text-transform: uppercase; letter-spacing: .14em; font-size: 12px; }
          .od-nb { white-space: nowrap; }

          /* Knoppen: pilvorm zoals op de website */
          .od-pil { display: inline-flex; align-items: center; justify-content: center; gap: 8px; border-radius: 999px; padding: 14px 24px; font-size: 15px; font-weight: 500; line-height: 1.2; text-decoration: none; border: 1px solid transparent; cursor: pointer; font-family: inherit; transition: background-color .15s ease, border-color .15s ease; }
          .od-pil svg { flex-shrink: 0; }
          .od-pil-wit { background: #fff; color: ${INK}; }
          .od-pil-wit:hover { background: ${MIST}; }
          .od-pil-ink { background: ${INK}; color: #fff; }
          .od-pil-ink:hover { background: #2A3D60; }
          .od-pil-glas { background: rgba(255,255,255,.05); border-color: rgba(255,255,255,.3); color: #fff; }
          .od-pil-glas:hover { background: rgba(255,255,255,.1); }

          /* Omslag */
          .od-cover { background: ${DEEP}; color: #fff; padding: 36px 0 0; background-image: linear-gradient(135deg, ${DEEP} 0%, #16233B 60%, #1D3557 130%); }
          .od-cover-top { display: flex; justify-content: space-between; align-items: center; gap: 16px; margin-bottom: 88px; }
          .od-cover-nr { color: rgba(255,255,255,.55); white-space: nowrap; }
          .od-cover-boven { color: ${ACCENT_LICHT}; letter-spacing: .2em; }
          .od-cover-titel { margin-top: 24px; font-size: 72px; font-weight: 600; line-height: .98; letter-spacing: -.035em; color: #fff; max-width: 900px; text-wrap: balance; }
          .od-cover-titel span { color: ${ACCENT_LICHT}; }
          .od-cover-tekst { margin-top: 28px; max-width: 580px; font-size: 18px; line-height: 1.6; color: rgba(255,255,255,.75); }
          .od-cover-acties { margin-top: 36px; display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
          .od-cover-status { display: inline-flex; align-items: center; gap: 8px; border-radius: 999px; padding: 12px 22px; font-size: 15px; font-weight: 500; background: rgba(255,255,255,.1); color: #fff; }
          .od-cover-status.ok { background: #fff; color: ${INK}; }
          .od-cover-status.ok svg { color: ${ACCENT}; }
          .od-cover-meta { margin-top: 44px; display: flex; flex-wrap: wrap; gap: 18px 44px; }
          .od-cover-meta dt { color: rgba(255,255,255,.5); font-size: 11px; letter-spacing: .12em; }
          .od-cover-meta dd { margin-top: 4px; font-size: 15px; color: rgba(255,255,255,.9); }
          .od-stats { margin-top: 44px; display: grid; grid-template-columns: repeat(var(--od-n, 3), minmax(0, 1fr)); border-top: 1px solid rgba(255,255,255,.15); }
          .od-stat { display: flex; flex-direction: column-reverse; padding: 26px 24px 30px 0; }
          .od-stat + .od-stat { padding-left: 24px; border-left: 1px solid rgba(255,255,255,.15); }
          .od-stat dt { margin-top: 10px; color: rgba(255,255,255,.55); font-size: 11px; letter-spacing: .12em; }
          .od-stat dd { font-size: 38px; font-weight: 600; line-height: 1; letter-spacing: -.03em; font-variant-numeric: tabular-nums; white-space: nowrap; }
          /* Net getekend zonder herladen: de tekenknop op de omslag is niet meer nodig */
          .od-o:has(.od-getekend) .od-cover-acties .od-pil-wit { display: none; }


          /* Hoofdstukken */
          .od-hfd { padding: 88px 0; border-top: 1px solid ${LINE}; }
          .od-hfd-mist { background: ${MIST}; }
          .od-eyebrow { display: flex; align-items: center; gap: 12px; color: ${ACCENT_DONKER}; }
          .od-eyebrow::before { content: ''; width: 24px; height: 1px; background: ${ACCENT_DONKER}; }
          .od-hfd-titel { margin-top: 20px; font-size: 52px; font-weight: 600; line-height: 1.02; letter-spacing: -.03em; color: ${INK}; text-wrap: balance; }
          .od-hfd-titel span { color: ${ACCENT_DONKER}; }
          .od-hfd-intro { margin-top: 20px; max-width: 560px; font-size: 17px; line-height: 1.6; color: ${STEEL}; }
          .od-hfd-inhoud { margin-top: 44px; }
          .od-sub { color: ${ACCENT_DONKER}; margin: 40px 0 14px; font-size: 11px; }
          .od-sub:first-child { margin-top: 0; }
          .od-klein { font-size: 14px; color: ${STEEL}; margin-top: 10px; }

          /* Kaarten en tabellen */
          .od-o .od-regels, .od-o .od-plan, .od-o .od-wa-lijst, .od-kaart { background: #fff; border: 1px solid ${LINE}; border-radius: 20px; overflow: hidden; }
          .od-kaart { padding: 24px 26px; }
          .od-kaart-schaduw { box-shadow: 0 24px 60px -30px rgba(28,42,68,.35); border-radius: 22px; }
          .od-o .od-regel { grid-template-columns: 1fr 80px 120px 120px; padding: 18px 24px; border-bottom-color: ${LINE}; font-size: 15px; }
          .od-o .od-regel-kop { background: ${MIST}; border-bottom-color: ${LINE}; color: ${STEEL}; padding-top: 12px; padding-bottom: 12px; font-size: 11px; font-weight: 600; letter-spacing: .12em; }
          .od-o .od-regel-titel { font-size: 16px; font-weight: 600; color: ${INK}; }
          .od-o .od-regel-sub { font-size: 14px; color: ${STEEL}; line-height: 1.6; }
          .od-o .od-regel-totaal { font-weight: 600; }
          .od-o .od-totals { margin-top: 20px; }
          .od-o .od-totals-box { width: 380px; }
          .od-o .od-tot-row { border-bottom-color: ${LINE}; font-size: 15px; padding: 10px 4px; }
          .od-o .od-tot-l { color: ${STEEL}; }
          .od-o .od-tot-final { background: ${INK}; border-radius: 18px; padding: 20px 24px; margin-top: 14px; align-items: flex-end; }
          .od-o .od-tot-final .od-l { color: ${SKY}; font-size: 11px; }
          .od-o .od-tot-final .od-v { font-size: 32px; font-weight: 600; letter-spacing: -.03em; line-height: 1; }
          .od-o .od-plan-rij, .od-o .od-wa-item { padding: 18px 24px; border-bottom-color: ${LINE}; font-size: 15px; }
          .od-o .od-plan-rij b { font-weight: 600; font-size: 17px; }
          .od-o .od-plan-sub, .od-wa-tekst { font-size: 14px; color: ${STEEL}; margin-top: 3px; line-height: 1.5; }
          .od-o .od-wa-door { font-size: 10px; font-weight: 500; letter-spacing: .12em; text-transform: uppercase; padding: 5px 12px; }
          .od-o .od-wa-door-ozvolt { background: ${INK}; color: #fff; }
          .od-o .od-wa-door-klant { background: ${MIST}; color: ${INK}; border: 1px solid ${LINE}; }
          .od-o .od-wa-door-gezamenlijk { background: #EAF2FC; color: ${ACCENT_DONKER}; }
          .od-o .od-bijlage-item { background: #fff; border-color: ${LINE}; border-radius: 16px; padding: 16px 20px; color: ${INK}; }
          .od-o .od-bijlage-icon { color: ${ACCENT_DONKER}; }
          .od-o .od-bijlage-type { color: ${STEEL}; }

          /* Thuisbatterij: drie stappen met de balken uit het logo (zoals 'Werkwijze' op de website) */
          .od-stappen { list-style: none; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 32px; }
          .od-stap-kop { display: flex; align-items: center; gap: 16px; }
          .od-stap-icoon { flex-shrink: 0; width: 44px; height: 44px; border-radius: 50%; border: 2px solid ${INK}; color: ${INK}; display: flex; align-items: center; justify-content: center; }
          .od-stap-balk { display: block; height: 8px; flex: 1; border-radius: 4px; }
          .od-stap-label { margin-top: 24px; color: ${ACCENT_DONKER}; font-size: 11px; }
          .od-stap-titel { margin-top: 8px; font-size: 22px; font-weight: 600; letter-spacing: -.01em; color: ${INK}; line-height: 1.2; }
          .od-stap-tekst { margin-top: 8px; font-size: 15px; line-height: 1.6; color: ${STEEL}; }
          .od-twee { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 32px; }

          /* Puntenlijst met rond vinkje */
          .od-punten { list-style: none; display: grid; gap: 14px; }
          .od-punten li { display: flex; align-items: flex-start; gap: 12px; font-size: 16px; color: ${INK}; }
          .od-vink { flex-shrink: 0; width: 20px; height: 20px; margin-top: 3px; border-radius: 50%; background: ${ACCENT}; color: #fff; display: flex; align-items: center; justify-content: center; }
          .od-punten b { font-weight: 600; font-variant-numeric: tabular-nums; }
          .od-punten a { color: ${ACCENT_DONKER}; text-underline-offset: 3px; }

          /* Akkoord */
          .od-o .od-akkoord { scroll-margin-top: 0; }
          .od-akkoord-grid { display: grid; grid-template-columns: 1fr 1.15fr; gap: 48px; align-items: start; }
          .od-melding { background: #fff; border: 1px solid ${LINE}; border-radius: 20px; padding: 24px 26px; font-size: 16px; color: ${STEEL}; max-width: 680px; }
          .od-melding strong { color: ${INK}; font-weight: 600; }
          .od-printonly { display: none; }

          /* Contact: verloopvlak met de drie balken */
          .od-cta { position: relative; overflow: hidden; border-radius: 28px; padding: 64px 48px; color: #fff; background: linear-gradient(135deg, ${INK} 0%, #22395E 55%, ${ACCENT_DONKER} 130%); display: grid; grid-template-columns: 1.4fr 1fr; gap: 48px; align-items: center; }
          .od-cta-titel { font-size: 52px; font-weight: 600; line-height: 1; letter-spacing: -.035em; text-wrap: balance; }
          .od-cta-titel span { color: ${ACCENT_LICHT}; }
          .od-cta-tekst { margin-top: 22px; max-width: 440px; font-size: 17px; line-height: 1.6; color: rgba(255,255,255,.75); }
          .od-cta-knoppen { margin-top: 30px; display: flex; flex-wrap: wrap; gap: 12px; }
          .od-balken { display: flex; flex-direction: column; gap: 26px; }
          .od-balken i { display: block; height: 34px; border-radius: 17px; }

          /* Voet */
          .od-voet { border-top: 1px solid ${LINE}; padding: 36px 0 44px; }
          .od-voet-rij { display: flex; justify-content: space-between; gap: 24px; flex-wrap: wrap; font-size: 14px; color: ${STEEL}; line-height: 1.8; }
          .od-voet-naam { font-size: 17px; font-weight: 600; color: ${INK}; letter-spacing: -.01em; }
          .od-voet a { text-decoration: none; }
          .od-voet-r { text-align: right; }
          .od-voet-links { margin-top: 14px; font-size: 13px; color: ${STEEL}; }
          .od-voet-links a { color: ${STEEL}; text-decoration: underline; text-underline-offset: 2px; }
          .od-onderaan { padding-bottom: 32px; }

          /* Vaste tekenbalk (alleen telefoon, zie media query) */
          .od-balk { display: none; }

          @media (max-width: 900px) {
            .od-cover-titel { font-size: 56px; }
            .od-hfd-titel, .od-cta-titel { font-size: 44px; }
            .od-stappen { grid-template-columns: 1fr; gap: 36px; }
            .od-twee { grid-template-columns: 1fr; }
            .od-akkoord-grid { grid-template-columns: 1fr; gap: 32px; }
            .od-cta { grid-template-columns: 1fr; }
            .od-balken { display: none; }
          }
          @media (max-width: 600px) {
            .od-wrap { padding: 0 20px; }
            .od-cover { padding-top: max(24px, env(safe-area-inset-top)); }
            .od-cover-top { margin-bottom: 56px; }
            .od-cover-titel { font-size: 42px; margin-top: 20px; }
            .od-cover-tekst { font-size: 17px; }
            .od-cover-acties .od-pil, .od-cover-status { width: 100%; }
            .od-cover-meta { margin-top: 36px; gap: 16px 28px; }
            .od-stats { margin-top: 36px; grid-template-columns: 1fr 1fr; }
            .od-stat { padding: 22px 12px 24px 0; }
            .od-stat:first-child { grid-column: 1 / -1; border-bottom: 1px solid rgba(255,255,255,.15); }
            .od-stat:first-child:last-child { border-bottom: none; }
            .od-stat + .od-stat { padding-left: 0; border-left: none; }
            .od-stat + .od-stat + .od-stat { padding-left: 16px; border-left: 1px solid rgba(255,255,255,.15); }
            .od-stat dd { font-size: 26px; }
            .od-stat:first-child dd { font-size: 40px; }
            .od-hfd { padding: 64px 0; }
            .od-hfd-titel { font-size: 36px; }
            .od-hfd-inhoud { margin-top: 32px; }
            .od-kaart { padding: 20px; }
            .od-o .od-regel { grid-template-columns: 1fr; padding: 18px 20px; }
            .od-o .od-regel-mobiel { margin-top: 10px; font-size: 14px; color: ${STEEL}; }
            .od-o .od-regel-mobiel b { color: ${INK}; font-size: 16px; font-weight: 600; }
            .od-o .od-totals-box { width: 100%; }
            .od-o .od-plan-rij, .od-o .od-wa-item { padding: 16px 20px; }
            .od-cta { border-radius: 22px; padding: 44px 26px; }
            .od-cta-titel { font-size: 36px; }
            .od-cta-knoppen .od-pil { flex: 1 1 100%; }
            .od-voet { padding-bottom: 110px; }
            .od-voet-rij { flex-direction: column; gap: 14px; }
            .od-voet-r { text-align: left; }

            .od-balk { display: flex; position: fixed; left: 0; right: 0; bottom: 0; z-index: 40; align-items: center; justify-content: space-between; gap: 12px; background: rgba(255,255,255,.95); -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px); border-top: 1px solid ${LINE}; padding: 10px 16px; padding-bottom: max(10px, env(safe-area-inset-bottom)); transition: transform .2s ease; }
            .od-balk[data-verborgen='1'] { transform: translateY(110%); }
            .od-o:has(.od-getekend) .od-balk { display: none; }
            .od-balk-k { color: ${STEEL}; font-size: 10px; letter-spacing: .14em; line-height: 1.3; }
            .od-balk-v { font-size: 21px; font-weight: 600; color: ${INK}; letter-spacing: -.02em; font-variant-numeric: tabular-nums; line-height: 1.15; }
            .od-balk .od-pil { padding: 13px 28px; }
          }
          @media (prefers-reduced-motion: reduce) { .od-balk, .od-pil { transition: none; } }

          /* Printen / opslaan als PDF: A4, omslag op eigen pagina, niets klikbaars */
          @page { size: A4; margin: 14mm; }
          @media print {
            html, body { background: #fff !important; }
            .od-o { font-size: 10.5pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            .od-wrap { max-width: none; padding: 0; }
            .od-cover { min-height: 262mm; padding: 16mm 14mm 0; display: flex; break-after: page; page-break-after: always; }
            .od-cover > .od-wrap { display: flex; flex-direction: column; width: 100%; }
            .od-cover-top { margin-bottom: auto; }
            .od-cover-titel { font-size: 46pt; }
            .od-stats { margin-top: 14mm; }
            .od-stat dd { font-size: 20pt; }
            .od-hfd { padding: 0; border-top: none; margin-top: 12mm; background: none; }
            .od-cover + .od-hfd { margin-top: 0; }
            .od-hfd-titel, .od-cta-titel { font-size: 26pt; }
            .od-hfd-inhoud { margin-top: 7mm; }
            .od-eyebrow, .od-hfd-titel, .od-hfd-intro, .od-sub { break-after: avoid; page-break-after: avoid; }
            .od-regel, .od-plan-rij, .od-wa-item, .od-totals, .od-kaart, .od-stappen li, .od-melding, .od-bijlage-item, .od-getekend, .od-cta, .od-hfd-slot,
            .od-o .uo-rij, .od-o .uo-tbl tr { break-inside: avoid; page-break-inside: avoid; }
            .od-akkoord-grid { grid-template-columns: 1fr; gap: 6mm; }
            .od-stappen { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8mm; }
            .od-twee { grid-template-columns: 1fr 1fr; }
            .od-kaart-schaduw { box-shadow: none; }
            .od-cta { padding: 12mm; grid-template-columns: 1fr; }
            .od-pil, .od-balk, .od-balken, .od-noprint, .od-sign-form, .od-pay,
            .kp-header, .kp-footer, .kp-terug, .kp-pdf-knop { display: none !important; }
            .od-printonly { display: block; }
            .od-akkoord:has(.od-getekend) .od-printonly { display: none; }
            .od-voet { margin-top: 8mm; padding: 5mm 0 0; break-before: avoid; page-break-before: avoid; }
            .kp-main { max-width: none !important; padding: 0 !important; }
          }
        `

export function offerteNummer(o: any) {
  return `OZVT-${String(o.offertenummer).padStart(4, '0')}`
}

export function offerteTotalen(o: any) {
  return berekenTotalen(leesRegels(o.regels), Number(o.korting_pct ?? 0), Number(o.btw_pct ?? 21))
}

function leesJson(v: any): any[] {
  if (Array.isArray(v)) return v
  if (typeof v === 'string') { try { const p = JSON.parse(v); return Array.isArray(p) ? p : [] } catch {} }
  return []
}
const leesRegels = leesJson
const tekst = (v: unknown) => String(v ?? '').trim()

/** Kop op de omslag. Er is geen titelveld op de offerte: bij één regel is dat de omschrijving, anders een neutrale kop. */
function omslagTitel(regels: any[]) {
  const enige = regels.length === 1 ? tekst(regels[0]?.omschrijving) : ''
  return enige && enige.length <= 60 ? enige : 'Uw offerte'
}

/**
 * Herkent een thuisbatterij-offerte aan de tekst van regels, opties en uitgangspunten.
 * Dan krijgt de pagina een eigen omslagkop en een hoofdstuk "Uw thuisbatterij".
 * `merk` is alleen gevuld als AlphaESS letterlijk in de offerte staat.
 */
function thuisbatterij(regels: any[], uoItems: { titel: string; tekst: string }[]): { merk: string | null } | null {
  const alles = [
    ...regels.map(r => `${tekst(r?.omschrijving)} ${tekst(r?.beschrijving)}`),
    ...uoItems.map(i => `${i.titel} ${i.tekst}`),
  ].join(' ')
  const alpha = /alpha[\s-]?ess/i.test(alles)
  if (!alpha && !/thuisbatterij/i.test(alles)) return null
  return { merk: alpha ? 'AlphaESS' : null }
}


export default function OfferteDocument({ o, tekenen, onderaan }: {
  o: any
  /** Wordt niet meer in het document zelf getoond: de betaallinks staan in het tekenblok (OfferteSignForm). */
  betaling?: OfferteBetaling | null
  tekenen: ReactNode
  onderaan?: ReactNode
}) {
  const regels = leesJson(o.regels)
  // Werkafspraken zonder tekst en bijlagen zonder link tonen we niet (geen lege rijen voor de klant)
  const waItems = leesJson(o.wa_items).filter((i: any) => tekst(i?.omschrijving) || tekst(i?.toelichting))
  const bijlagen = leesJson(o.bijlagen).filter((b: any) => tekst(b?.url))
  const uoItems = parseUoItems(o.uo_items)
  const opties = uoItems.filter(i => i.soort === 'optie')
  const uitgangspunten = uoItems.filter(i => i.soort !== 'optie')
  const btwPct = Number(o.btw_pct ?? 21)
  const totalen = offerteTotalen(o)
  const offerteNr = offerteNummer(o)
  // Volledig uitgewerkte thuisbatterij-offerte: er is in het CRM een systeem gekozen (offertes.batterij).
  // Alleen herkend aan de tekst (zonder systeem): de eenvoudige batterijversie van vóór deze opbouw.
  const bCfg = leesBatterij(o.batterij)
  const volledig = batterijIngevuld(bCfg) ? bCfg : null
  const systeem = volledig ? berekenSysteem(volledig) : null
  const herkend = thuisbatterij(regels, uoItems)
  const batterij = volledig ? { merk: systeem?.merk || herkend?.merk || null } : herkend
  // Laadpaal uit de productlijst met foto (o.laadpaal, door de server gezet). Een thuisbatterij gaat altijd voor.
  const laadpaal = batterij ? null : leesLaadpaal(o.laadpaal)?.product ?? null
  const fmtDatum = (d: any) => new Date(d).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Amsterdam' })
  const datum = o.datum ? fmtDatum(o.datum) : null
  const geldigTot = o.geldig_tot ? fmtDatum(o.geldig_tot) : null
  const isGeaccepteerd = !!o.accepted_at || o.status === 'geaccepteerd'
  // Vervangen door een nieuwere versie of verlopen: alleen nog ter inzage, niet meer te tekenen
  const isVervangen = !isGeaccepteerd && o.status === 'vervangen'
  const isVerlopen = !isGeaccepteerd && o.status === 'verlopen'
  const kanTekenen = !isGeaccepteerd && !isVervangen && !isVerlopen
  // Adresblok: door de server gezet (o.klant_blok, zie lib/klant-gegevens.ts); anders alleen naam + locatie
  const blok: KlantBlok = o.klant_blok ?? maakKlantBlok({ naam: o.klant_naam, locatie: o.klant_adres })
  const zakelijk = blok.zakelijk
  const klantNaam = tekst(blok.naam) || tekst(o.klant_naam)
  const klantAdres = blok.adresRegels.join(', ')
  const getekendOp = o.accepted_at
    ? new Date(o.accepted_at).toLocaleString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Amsterdam' })
    : null
  const fmtAantal = (n: any) => Number(n).toLocaleString('nl-NL', { maximumFractionDigits: 2 })

  // Betaalplan: zichtbaar vóór ondertekenen, zodat de klant weet waar hij voor tekent
  const is5050 = !!o.betaling_50_50
  const [termijn1, termijn2] = betaalplanTermijnen(totalen.inclBtw)
  const heeftBedrag = totalen.inclBtw > 0

  const waLink = `https://wa.me/${OZVOLT_WA}?text=${encodeURIComponent(`Hallo Ozvolt, ik heb een vraag over offerte ${offerteNr}.`)}`
  const mailLink = `mailto:${OZVOLT_MAIL}?subject=${encodeURIComponent(`Vraag over offerte ${offerteNr}`)}`

  // Hoofdstukken zonder inhoud vallen weg; de nummering schuift door
  const toonSituatie = uitgangspunten.length > 0
  const rv = volledig && systeem && volledig.rekenvoorbeeld.aan ? berekenRekenvoorbeeld(volledig, systeem) : null
  const netto = volledig ? nettoInvestering(volledig, totalen.inclBtw) : null
  const fotoOmslag = volledig ? omslagFoto(volledig) : laadpaal ? laadpaalOmslag(laadpaal) : null
  const renderOmslag = !!fotoOmslag?.vrijstaand
  const sysTekst = systeem ? systeemTekst(systeem) : ''
  const toonInvestering = regels.length > 0 || opties.length > 0
  let teller = 0
  const volgende = () => ++teller

  const stats = (volledig && systeem ? [
    systeem.totaalKwh !== null && { k: 'Opslag', v: fmtKwh(systeem.totaalKwh) },
    systeem.omvormerKw !== null && { k: 'Omvormer', v: `${fmtGetal(systeem.omvormerKw, 1)} kW` },
    (volledig.aansluiting || systeem.fasen) && { k: 'Aansluiting', v: volledig.aansluiting || systeem.fasen },
    noodstroomLabel(volledig) && { k: 'Noodstroom', v: noodstroomLabel(volledig) },
  ] : [
    laadpaal && laadvermogen(laadpaal) && { k: 'Laadvermogen', v: laadvermogen(laadpaal)! },
    zakelijk && heeftBedrag && { k: 'Totaal excl. btw', v: formatEuro(totalen.naTotaal) },
    heeftBedrag && { k: `Totaal incl. ${btwPct}% btw`, v: formatEuro(totalen.inclBtw) },
    o.geldig_tot && { k: 'Geldig tot', v: new Date(o.geldig_tot).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Amsterdam' }).replace('.', '') },
  ]).filter(Boolean) as { k: string; v: string }[]

  const coverTekst = isVervangen
    ? 'Deze offerte is vervangen door een nieuwere versie en kan niet meer worden ondertekend. De actuele offerte vindt u in uw klantportaal.'
    : isVerlopen
    ? 'De geldigheid van deze offerte is verstreken. Neem contact met ons op als u de werkzaamheden alsnog wilt laten uitvoeren.'
    : isGeaccepteerd
    ? 'Dank voor uw akkoord. Wij nemen contact met u op om de werkzaamheden in te plannen.'
    : volledig && systeem?.totaalKwh && systeem.kwhPerModule && systeem.modules > 1
    ? `Een systeem met ${systeem.modules} modules van ${fmtKwh(systeem.kwhPerModule)}: samen ${fmtKwh(systeem.totaalKwh)} opslag voor uw eigen stroom.`
    : volledig && systeem?.totaalKwh
    ? `Een systeem met ${fmtKwh(systeem.totaalKwh)} opslag voor uw eigen stroom.`
    : 'Hieronder vindt u de werkzaamheden, de prijs en de afspraken. Bent u akkoord, dan ondertekent u direct online.'

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: OD_CSS + OD_OFFERTE_CSS + (volledig || laadpaal ? OD_BATTERIJ_CSS : '') }} />
      <div className={`od od-o${volledig ? ' od-batterij' : ''}`}>

        {/* Omslag */}
        <header className={`od-cover${fotoOmslag ? (renderOmslag ? ' od-cover-render' : ' od-cover-foto') : ''}`}>
          {fotoOmslag && !renderOmslag && (
            <img className="od-cover-beeld" src={fotoOmslag.url} alt={fotoOmslag.alt} fetchPriority="high" decoding="async" />
          )}
          <div className="od-wrap">
            <div className="od-cover-top">
              <OzvoltLogo variant="neg" size={32} />
              <span className="od-mono od-cover-nr">{offerteNr}</span>
            </div>

            <div className={renderOmslag ? 'od-cover-grid' : undefined}>
            <div>
              <div className="od-mono od-cover-boven">Persoonlijke offerte{batterij ? ' · Thuisbatterij' : laadpaal ? ' · Laadpaal' : ''}</div>
              <h1 className="od-cover-titel">
                {batterij ? 'Uw thuisbatterij' : laadpaal ? 'Uw laadpaal' : omslagTitel(regels)}
                <br />
                <span>{batterij?.merk ? `van ${batterij.merk}` : laadpaal ? laadpaalNaam(laadpaal) : klantNaam ? `voor ${klantNaam}` : offerteNr}</span>
              </h1>
              <p className="od-cover-tekst">{coverTekst}</p>

              <div className="od-cover-acties">
                {isVervangen ? (
                  <span className="od-cover-status">Vervangen</span>
                ) : isVerlopen ? (
                  <span className="od-cover-status">Verlopen</span>
                ) : isGeaccepteerd ? (
                  <span className="od-cover-status ok"><IcoonCheck /> Getekend{tekst(o.accepted_name) ? ` door ${o.accepted_name}` : ''}</span>
                ) : (
                  <a href="#akkoord" className="od-pil od-pil-wit">Bekijk en teken <IcoonPijl /></a>
                )}
                <a href={`tel:${OZVOLT_TEL}`} className="od-pil od-pil-glas">Bel {OZVOLT_TEL_LEESBAAR}</a>
              </div>

              <dl className="od-cover-meta">
                {klantNaam && <div><dt className="od-mono">Voorstel voor</dt><dd>{klantNaam}</dd></div>}
                {blok.tav && <div><dt className="od-mono">T.a.v.</dt><dd>{blok.tav}</dd></div>}
                <div><dt className="od-mono">Offertenummer</dt><dd>{offerteNr}</dd></div>
                {datum && <div><dt className="od-mono">Datum</dt><dd>{datum}</dd></div>}
                {volledig && geldigTot && <div><dt className="od-mono">Geldig tot</dt><dd>{geldigTot}</dd></div>}
                {klantAdres && <div><dt className="od-mono">Adres</dt><dd>{klantAdres}</dd></div>}
                {blok.kvk && <div><dt className="od-mono">KvK</dt><dd>{blok.kvk}</dd></div>}
                {blok.btw && <div><dt className="od-mono">Btw-nummer</dt><dd>{blok.btw}</dd></div>}
                {sysTekst && <div><dt className="od-mono">Systeem</dt><dd>{sysTekst}</dd></div>}
              </dl>

              {stats.length > 0 && (
                <dl className="od-stats" style={{ ['--od-n' as any]: stats.length }}>
                  {stats.map(s => (
                    <div className="od-stat" key={s.k}>
                      <dt className="od-mono">{s.k}</dt>
                      <dd>{s.v}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
            {renderOmslag && fotoOmslag && (
              <div className="od-cover-product">
                <img src={fotoOmslag.url} alt={fotoOmslag.alt} fetchPriority="high" decoding="async" />
              </div>
            )}
            </div>
          </div>
        </header>

        {/* Thuisbatterij: korte uitleg en wat bij de plaatsing hoort */}
        {batterij && !volledig && (
          <Hoofdstuk nr={volgende()} boven={batterij.merk ? `Uw thuisbatterij · ${batterij.merk}` : 'Uw thuisbatterij'} titel="Overdag opslaan." accent="’s Avonds gebruiken."
            intro="Zo werkt een thuisbatterij in uw woning. Model en capaciteit vindt u bij de werkzaamheden en prijs.">
            <BatterijStappen />
            <h3 className="od-mono od-sub">Bij de plaatsing inbegrepen</h3>
            <div className="od-kaart">
              <ul className="od-punten od-twee">
                {BATTERIJ_INBEGREPEN.map(p => <Punt key={p}>{p}</Punt>)}
              </ul>
            </div>
          </Hoofdstuk>
        )}

        {/* Laadpaal: specificaties uit de datasheet */}
        {laadpaal && <HfdLaadpaal nr={volgende()} p={laadpaal} />}

        {/* Uw situatie: de uitgangspunten waarop de offerte is gebaseerd */}
        {volledig && systeem && (
          <>
            <HfdSituatie nr={volgende()} c={volledig} s={systeem}
              uitgangspunten={toonSituatie ? <UitgangspuntenOptiesWeergave items={uitgangspunten} btwPct={btwPct} toon="uitgangspunten" /> : null} />
            {rv && <HfdVerdienen nr={volgende()} rv={rv} />}
            <HfdSysteem nr={volgende()} s={systeem} />
            {heeftSpecs(systeem) && <HfdSpecificaties nr={volgende()} s={systeem} />}
            {volledig.noodstroom.stand !== 'niet' && <HfdNoodstroom nr={volgende()} c={volledig} s={systeem} btwPct={btwPct} />}
          </>
        )}

        {toonSituatie && !volledig && (
          <Hoofdstuk nr={volgende()} boven="Uw situatie" titel="Waar deze offerte" accent="van uitgaat."
            intro="De prijs is gebaseerd op onderstaande uitgangspunten. Klopt er iets niet, laat het ons dan weten.">
            <UitgangspuntenOptiesWeergave items={uitgangspunten} btwPct={btwPct} toon="uitgangspunten" />
          </Hoofdstuk>
        )}

        {/* Uw investering: regels, totalen en losse opties */}
        {toonInvestering && (
          <Hoofdstuk nr={volgende()} boven="Uw investering" titel="Werkzaamheden" accent="en prijs.">
            {regels.length > 0 && (
              <>
                <div className="od-regels">
                  <div className="od-regel od-regel-kop">
                    <span>Omschrijving</span><span className="od-r">Aantal</span><span className="od-r">Stukprijs</span><span className="od-r">Totaal</span>
                  </div>
                  {regels.map((r: any, i: number) => (
                    <div className="od-regel" key={i}>
                      <div>
                        <div className="od-regel-titel">{tekst(r.omschrijving) || 'Werkzaamheden'}</div>
                        {tekst(r.beschrijving) && <div className="od-regel-sub">{r.beschrijving}</div>}
                        <div className="od-regel-mobiel">
                          <span>{fmtAantal(r.aantal)} × {formatEuro(Number(r.prijs))}</span>
                          <b>{formatEuro(Number(r.aantal) * Number(r.prijs))}</b>
                        </div>
                      </div>
                      <span className="od-r">{fmtAantal(r.aantal)}</span>
                      <span className="od-r">{formatEuro(Number(r.prijs))}</span>
                      <span className="od-r od-regel-totaal">{formatEuro(Number(r.aantal) * Number(r.prijs))}</span>
                    </div>
                  ))}
                </div>

                <div className="od-totals">
                  <div className="od-totals-box">
                    {!(zakelijk && totalen.korting <= 0) && (
                      <div className="od-tot-row"><span className="od-tot-l">Subtotaal excl. btw</span><span className="od-tot-v">{formatEuro(totalen.subtotaal)}</span></div>
                    )}
                    {totalen.korting > 0 && (
                      <div className="od-tot-row">
                        <span className="od-tot-l" style={{ color: ACCENT_DONKER }}>Korting</span>
                        <span className="od-tot-v" style={{ color: ACCENT_DONKER }}>− {formatEuro(totalen.korting)}</span>
                      </div>
                    )}
                    {zakelijk && (
                      <div className="od-tot-row"><span className="od-tot-l" style={{ fontWeight: 700 }}>Totaal excl. btw</span><span className="od-tot-v" style={{ fontWeight: 700 }}>{formatEuro(totalen.naTotaal)}</span></div>
                    )}
                    <div className="od-tot-row"><span className="od-tot-l">Btw {btwPct}%</span><span className="od-tot-v">{formatEuro(totalen.btw)}</span></div>
                    <div className="od-tot-final">
                      <span className="od-l od-mono">Totaal incl. btw</span>
                      <span className="od-v">{formatEuro(totalen.inclBtw)}</span>
                    </div>
                  </div>
                </div>
                {volledig && <BatterijNetto c={volledig} netto={netto} />}
              </>
            )}

            {opties.length > 0 && (
              <>
                <h3 className="od-mono od-sub">Opties, niet in het totaal</h3>
                <UitgangspuntenOptiesWeergave items={opties} btwPct={btwPct} toon="opties" />
              </>
            )}
          </Hoofdstuk>
        )}

        {/* Inbegrepen en voorwaarden: werkafspraken, betaling, geldigheid, garantie, bijlagen */}
        <Hoofdstuk nr={volgende()}
          boven={volledig ? (volledig.btw.aan ? 'Inbegrepen en btw' : 'Inbegrepen en voorwaarden') : 'Inbegrepen en voorwaarden'}
          titel={volledig ? 'Wat erbij zit,' : 'Afspraken, betaling'}
          accent={volledig ? (volledig.btw.aan ? 'btw en voorwaarden.' : 'en de voorwaarden.') : 'en garantie.'}>
          {volledig && <BatterijInbegrepen c={volledig} />}
          {waItems.length > 0 && (
            <>
              <h3 className="od-mono od-sub">Wie doet wat</h3>
              <div className="od-wa-lijst">
                {waItems.map((item: any, i: number) => (
                  <div className="od-wa-item" key={i}>
                    <div>
                      {tekst(item.omschrijving) && <div style={{ fontWeight: 600 }}>{item.omschrijving}</div>}
                      {tekst(item.toelichting) && <div className="od-wa-tekst"><ToelichtingTekst tekst={item.toelichting} /></div>}
                    </div>
                    <span className={`od-wa-door od-wa-door-${item.door === 'klant' || item.door === 'gezamenlijk' ? item.door : 'ozvolt'}`}>
                      {item.door === 'klant' ? 'Klant' : item.door === 'gezamenlijk' ? 'Gezamenlijk' : 'Ozvolt'}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}

          {heeftBedrag && (
            <>
              <h3 className="od-mono od-sub">Betaling</h3>
              <div className="od-plan">
                {is5050 ? (
                  <>
                    <div className="od-plan-rij">
                      <div>
                        <div style={{ fontWeight: 600 }}>50% bij start</div>
                        <div className="od-plan-sub">Voorschotfactuur bij aanvang van de werkzaamheden</div>
                      </div>
                      <b>{formatEuro(termijn1)}</b>
                    </div>
                    <div className="od-plan-rij">
                      <div>
                        <div style={{ fontWeight: 600 }}>50% na oplevering</div>
                        <div className="od-plan-sub">Eindfactuur; u kunt deze ook eerder al voldoen</div>
                      </div>
                      <b>{formatEuro(termijn2)}</b>
                    </div>
                  </>
                ) : (
                  <div className="od-plan-rij">
                    <div>
                      <div style={{ fontWeight: 600 }}>Betaling na oplevering</div>
                      <div className="od-plan-sub">U ontvangt de factuur na oplevering van de werkzaamheden</div>
                    </div>
                    <b>{formatEuro(totalen.inclBtw)}</b>
                  </div>
                )}
              </div>
              <div className="od-klein">Bedragen incl. {btwPct}% btw.</div>
            </>
          )}

          <h3 className="od-mono od-sub">Voorwaarden</h3>
          <div className="od-kaart">
            <ul className="od-punten">
              {geldigTot && <Punt>Deze offerte is geldig tot <b>{geldigTot}</b>.</Punt>}
              {heeftBedrag && (zakelijk
                ? <Punt>Totaal <b>{formatEuro(totalen.naTotaal)}</b> excl. btw, <b>{formatEuro(totalen.inclBtw)}</b> incl. {btwPct}% btw.</Punt>
                : <Punt>Alle bedragen in het totaal zijn inclusief {btwPct}% btw.</Punt>)}
              {opties.length > 0 && <Punt>Opties zijn niet in het totaal opgenomen en voeren wij alleen uit na overleg met u.</Punt>}
              <Punt>1 jaar garantie op de uitgevoerde werkzaamheden, vanaf de dag van oplevering.</Punt>
              <Punt>Op al onze werkzaamheden zijn onze <a href={VOORWAARDEN_URL} target="_blank" rel="noreferrer">algemene voorwaarden</a> van toepassing.</Punt>
            </ul>
          </div>

          {bijlagen.length > 0 && (
            <>
              <h3 className="od-mono od-sub">Bijlagen</h3>
              <div className="od-bijlagen-list">
                {bijlagen.map((b: any, i: number) => (
                  <a key={i} href={b.url} target="_blank" rel="noreferrer" className="od-bijlage-item">
                    <Icon name="pdf" size={20} className="od-bijlage-icon" />
                    <span className="od-bijlage-naam">{tekst(b.naam) || `Bijlage ${i + 1}`}</span>
                    {tekst(b.type) && <span className="od-bijlage-type od-mono">{b.type}</span>}
                  </a>
                ))}
              </div>
            </>
          )}
        </Hoofdstuk>

        {/* Akkoord */}
        <Hoofdstuk
          nr={volgende()}
          id="akkoord"
          className="od-akkoord od-hfd-mist"
          boven="Akkoord"
          titel={isVervangen ? 'Deze offerte' : isVerlopen ? 'Deze offerte' : isGeaccepteerd ? 'Uw akkoord' : 'Akkoord?'}
          accent={isVervangen ? 'is vervangen.' : isVerlopen ? 'is verlopen.' : isGeaccepteerd ? 'is ontvangen.' : 'Onderteken online.'}
        >
          {isVervangen ? (
            <div className="od-melding">
              <strong>Deze versie kan niet meer worden ondertekend.</strong> Er is een nieuwere versie van deze offerte gemaakt. U vindt de actuele offerte in uw klantportaal, of neem contact met ons op.
            </div>
          ) : isVerlopen ? (
            <div className="od-melding">
              <strong>De geldigheid van deze offerte is verstreken{geldigTot ? ` op ${geldigTot}` : ''}.</strong> Online ondertekenen is niet meer mogelijk. Neem contact met ons op, dan sturen wij u een actuele offerte.
            </div>
          ) : (
            <div className="od-akkoord-grid">
              <div>
                <div className="od-mono od-sub">{isGeaccepteerd ? 'U bent akkoord gegaan met' : 'U gaat akkoord met'}</div>
                <ul className="od-punten">
                  <Punt>Offerte <b>{offerteNr}</b>{datum ? ` van ${datum}` : ''}</Punt>
                  {heeftBedrag && <Punt>Totaalbedrag <b>{formatEuro(totalen.inclBtw)}</b> incl. {btwPct}% btw</Punt>}
                  {!isGeaccepteerd && geldigTot && <Punt>Geldig tot <b>{geldigTot}</b></Punt>}
                  {heeftBedrag && (is5050
                    ? <Punt>Betaling in twee termijnen: <b>{formatEuro(termijn1)}</b> bij start en <b>{formatEuro(termijn2)}</b> na oplevering</Punt>
                    : <Punt>Betaling na oplevering van de werkzaamheden</Punt>)}
                </ul>
                {kanTekenen && (
                  <p className="od-printonly od-klein">Ondertekenen kan online via de link die u van ons heeft ontvangen.</p>
                )}
                {isGeaccepteerd && getekendOp && tekst(o.accepted_name) && (
                  <p className="od-printonly od-klein">Ondertekend door {o.accepted_name} op {getekendOp}.</p>
                )}
              </div>
              <div>{tekenen}</div>
            </div>
          )}
        </Hoofdstuk>

        {/* Contact + voet blijven bij het printen bij elkaar */}
        <div className="od-hfd-slot">
          <section className="od-hfd">
            <div className="od-wrap">
              <div className="od-cta">
                <div>
                  <div className="od-mono" style={{ color: ACCENT_LICHT }}>{String(volgende()).padStart(2, '0')} · Contact</div>
                  <h2 className="od-cta-titel" style={{ marginTop: 20 }}>Vragen over <span>deze offerte?</span></h2>
                  <p className="od-cta-tekst">
                    Bel, app of mail Ahmet. Bereikbaar van maandag t/m vrijdag, 08:00 tot 18:00 uur.
                    <span className="od-printonly"> {OZVOLT_TEL_LEESBAAR} · {OZVOLT_MAIL}</span>
                  </p>
                  <div className="od-cta-knoppen">
                    <a href={`tel:${OZVOLT_TEL}`} className="od-pil od-pil-wit"><IcoonTelefoon /> Bel {OZVOLT_TEL_LEESBAAR}</a>
                    <a href={waLink} className="od-pil od-pil-glas"><IcoonWhatsApp /> WhatsApp</a>
                    <a href={mailLink} className="od-pil od-pil-glas"><IcoonMail /> Mail</a>
                  </div>
                </div>
                <div className="od-balken" aria-hidden="true">
                  <i style={{ marginLeft: '22%', background: '#fff' }} />
                  <i style={{ background: SKY }} />
                  <i style={{ marginLeft: '44%', background: ACCENT }} />
                </div>
              </div>
            </div>
          </section>

          {/* Voet: bedrijfsgegevens */}
          <footer className="od-voet">
            <div className="od-wrap od-voet-rij">
              <div>
                <div className="od-voet-naam">{BEDRIJF.naam}</div>
                <div>KvK 99837366 · Btw NL005413208B33</div>
                {bedrijfAdres() && <div>{bedrijfAdres()}</div>}
                {BEDRIJF.iban && <div>IBAN <span className="od-nb">{ibanLeesbaar()}</span></div>}
              </div>
              <div className="od-voet-r">
                <div><a href={`tel:${OZVOLT_TEL}`} className="od-nb">{OZVOLT_TEL_LEESBAAR}</a></div>
                <div><a href={`mailto:${OZVOLT_MAIL}`}>{OZVOLT_MAIL}</a></div>
                <div><a href="https://www.ozvoltelektro.nl">ozvoltelektro.nl</a></div>
              </div>
            </div>
            <nav className="od-wrap od-voet-links od-noprint" aria-label="Juridische informatie">
              {OPENBARE_PAGINAS.map((p, i) => <span key={p.href}>{i > 0 && ' · '}<a href={p.href}>{p.label}</a></span>)}
            </nav>
          </footer>
        </div>

        {onderaan && <div className="od-wrap od-noprint od-onderaan">{onderaan}</div>}

        {/* Telefoon: vaste balk met totaal en tekenknop zolang er nog getekend kan worden */}
        {kanTekenen && heeftBedrag && <OfferteTekenBalk totaal={formatEuro(totalen.inclBtw)} />}
      </div>
    </>
  )
}

export function IcoonMail() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>
}
export function IcoonPijl() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14M5 12l7 7 7-7" /></svg>
}
export function IcoonCheck() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
}
export function IcoonTelefoon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" /></svg>
}
export function IcoonWhatsApp() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.5 14.4c-.3-.1-1.8-.9-2-1-.3-.1-.5-.1-.7.1-.2.3-.8 1-.9 1.2-.2.2-.3.2-.6.1-.3-.1-1.3-.5-2.4-1.5-.9-.8-1.5-1.8-1.7-2.1-.2-.3 0-.5.1-.6l.4-.5c.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.5s1.1 2.9 1.2 3.1c.1.2 2.1 3.2 5.1 4.5.7.3 1.3.5 1.7.6.7.2 1.4.2 1.9.1.6-.1 1.8-.7 2-1.4.2-.7.2-1.3.2-1.4-.1-.1-.3-.2-.6-.3zM12 21.8c-1.8 0-3.5-.5-5-1.4l-.4-.2-3.7 1 1-3.6-.2-.4C2.7 15.6 2.2 13.8 2.2 12 2.2 6.6 6.6 2.2 12 2.2c2.6 0 5.1 1 6.9 2.9 1.8 1.8 2.9 4.3 2.9 6.9 0 5.4-4.4 9.8-9.8 9.8zm8.4-18.2C18.1 1.3 15.2.1 12 .1 5.5.1.1 5.5.1 12c0 2.1.5 4.1 1.6 5.9L0 24l6.3-1.6c1.7.9 3.7 1.4 5.7 1.4 6.5 0 11.9-5.3 11.9-11.9 0-3.2-1.2-6.1-3.5-8.3z" /></svg>
}
