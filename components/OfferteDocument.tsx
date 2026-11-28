import type { ReactNode } from 'react'
import type { OfferteBetaling } from '@/lib/offerte-betalen'
import { berekenTotalen, betaalplanTermijnen, formatEuro } from '@/lib/utils'
import Icon from '@/components/Icon'
import OfferteTekenBalk from '@/components/OfferteTekenBalk'
import { BEDRIJF, ibanLeesbaar } from '@/lib/betalen'
import UitgangspuntenOptiesWeergave from '@/components/UitgangspuntenOptiesWeergave'
import { parseUoItems } from '@/lib/uitgangspunten'
import ToelichtingTekst from '@/components/ToelichtingTekst'

// Offerte zoals de klant hem ziet. Gedeeld door de publieke link (/offerte/<token>)
// en het klantportaal (/klant/offerte/<id>), zodat beide er precies hetzelfde uitzien.
// Klassen zijn met od- geprefixt zodat CRM/klantportaal-CSS er niet mee botst.
//
// Opbouw: omslag, genummerde hoofdstukken (alleen als ze inhoud hebben), voet.
// OD_CSS is de gedeelde basis (ook gebruikt door FactuurDocument); OD_OFFERTE_CSS is de
// opmaak van het offertevoorstel zelf. De pagina's zetten de fonts (--font-fraunces,
// --font-inter) via lib/offerte-fonts.ts; zonder die variabelen valt de tekst terug op
// Georgia / systeemletter.

const SITE = 'https://portaal.ozvoltelektro.nl'
const NAVY = '#1b2d4a'
const GREEN = '#1a7a3c'
const OZVOLT_TEL = '+31644998789'
const OZVOLT_WA = '31644998789'
const OZVOLT_MAIL = 'financien@ozvoltelektro.nl'
const PAPIER = '#f6f2ea'
const SERIF = "var(--font-fraunces), 'Fraunces', Georgia, 'Times New Roman', serif"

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

// Opmaak van het offertevoorstel: omslag, hoofdstukken, voet, vaste tekenbalk en print (A4).
// Breekpunt blijft 600px, gelijk aan OD_CSS (een A4-printpagina is breder en krijgt dus de tabel).
export const OD_OFFERTE_CSS = `
          .od-o { font-family: var(--font-inter), 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: ${PAPIER}; color: #1f2937; font-size: 15px; line-height: 1.6; overflow-wrap: break-word; }
          .od-o-page { max-width: 880px; margin: 0 auto; padding: 28px 20px 72px; }
          .od-serif { font-family: ${SERIF}; font-optical-sizing: auto; }

          /* Omslag */
          .od-cover { position: relative; overflow: hidden; background: ${NAVY}; color: #fff; border-radius: 20px; padding: 36px 48px 44px; border-top: 5px solid ${GREEN}; }
          .od-cover-top { display: flex; justify-content: space-between; align-items: center; gap: 16px; margin-bottom: 72px; }
          .od-cover-logo { height: 40px; width: auto; display: block; }
          .od-cover-nr { font-size: 12px; font-weight: 600; letter-spacing: .14em; color: rgba(255,255,255,.6); white-space: nowrap; }
          .od-cover-boven { font-size: 12px; font-weight: 600; letter-spacing: .18em; text-transform: uppercase; color: #8fd4a8; margin-bottom: 14px; }
          .od-cover-titel { font-family: ${SERIF}; font-size: 46px; font-weight: 500; line-height: 1.08; letter-spacing: -.02em; color: #fff; max-width: 640px; text-wrap: balance; }
          .od-cover-chips { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 28px; }
          .od-cover-chip { border: 1px solid rgba(255,255,255,.22); background: rgba(255,255,255,.06); border-radius: 12px; padding: 10px 16px; min-width: 0; }
          .od-cover-chip-k { display: block; font-size: 11px; font-weight: 600; letter-spacing: .1em; text-transform: uppercase; color: rgba(255,255,255,.6); }
          .od-cover-chip-v { display: block; font-size: 17px; font-weight: 700; color: #fff; font-variant-numeric: tabular-nums; margin-top: 1px; }
          .od-cover-voor { margin-top: 44px; padding-top: 28px; border-top: 1px solid rgba(255,255,255,.16); display: flex; justify-content: space-between; align-items: flex-end; gap: 28px; flex-wrap: wrap; }
          .od-cover-voor-k { font-size: 12px; font-weight: 600; letter-spacing: .14em; text-transform: uppercase; color: rgba(255,255,255,.6); margin-bottom: 4px; }
          .od-cover-naam { font-family: ${SERIF}; font-size: 26px; font-weight: 500; color: #fff; line-height: 1.2; }
          .od-cover-meta { display: grid; grid-template-columns: repeat(2, minmax(0, auto)); gap: 12px 32px; margin-top: 18px; }
          .od-cover-meta dt { font-size: 11px; font-weight: 600; letter-spacing: .1em; text-transform: uppercase; color: rgba(255,255,255,.55); }
          .od-cover-meta dd { font-size: 14px; font-weight: 500; color: #fff; }
          .od-cover-actie { flex-shrink: 0; }
          .od-cover-status { display: inline-flex; align-items: center; gap: 8px; border-radius: 999px; padding: 10px 18px; font-size: 14px; font-weight: 700; background: rgba(255,255,255,.1); border: 1px solid rgba(255,255,255,.25); color: #fff; }
          .od-cover-status.ok { background: #e9f7ee; border-color: #e9f7ee; color: #14602f; }
          .od-cover-tekst { margin-top: 24px; font-size: 15px; color: rgba(255,255,255,.82); max-width: 560px; }
          .od-o .od-btn-groen:hover { background: #166a33; }
          /* Net getekend zonder herladen: de tekenknop op de omslag is niet meer nodig */
          .od-o:has(.od-getekend) .od-cover-actie .od-btn { display: none; }

          /* Hoofdstukken */
          .od-hfd { margin-top: 64px; }
          .od-hfd-kop { display: flex; align-items: flex-start; gap: 22px; margin-bottom: 24px; }
          .od-hfd-nr { font-family: ${SERIF}; font-size: 54px; font-weight: 400; line-height: .95; color: ${NAVY}; opacity: .28; font-variant-numeric: lining-nums; flex-shrink: 0; min-width: 68px; }
          .od-hfd-boven { font-size: 12px; font-weight: 700; letter-spacing: .16em; text-transform: uppercase; color: ${GREEN}; margin-bottom: 4px; }
          .od-hfd-titel { font-family: ${SERIF}; font-size: 30px; font-weight: 500; line-height: 1.15; letter-spacing: -.015em; color: ${NAVY}; text-wrap: balance; }
          .od-hfd-intro { font-size: 15px; color: #4b5563; max-width: 620px; margin-bottom: 20px; }
          .od-sub { font-size: 12px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: #6b7280; margin: 28px 0 10px; }
          .od-sub:first-child { margin-top: 0; }
          .od-klein { font-size: 13px; color: #6b7280; margin-top: 8px; }

          /* Kaarten op papier: wit met een warme rand */
          .od-o .od-regels, .od-o .od-plan, .od-o .od-wa-lijst, .od-kaart { background: #fff; border: 1px solid #e6dfd1; border-radius: 14px; }
          .od-kaart { padding: 20px 22px; }
          .od-o .od-regel-kop { background: #fbf9f4; border-bottom-color: #e6dfd1; color: #6b7280; }
          .od-o .od-regel, .od-o .od-plan-rij, .od-o .od-wa-item { border-bottom-color: #f0ebe0; }
          .od-o .od-regel-sub, .od-o .od-plan-sub { color: #6b7280; }
          .od-o .od-tot-row { border-bottom-color: #e6dfd1; font-size: 14px; }
          .od-o .od-tot-l { color: #4b5563; }
          .od-o .od-totals-box { width: 340px; }
          .od-o .od-tot-final .od-v { font-size: 24px; }
          .od-o .od-bijlage-item { background: #fff; border-color: #e6dfd1; border-radius: 14px; }
          .od-o .od-wa-door-klant { background: #f1efe9; color: #4b5563; }
          .od-o .od-wa-door-gezamenlijk { background: #f1efe9; color: ${NAVY}; }
          .od-wa-tekst { font-size: 13px; color: #6b7280; margin-top: 3px; line-height: 1.5; }

          /* Voorwaarden als korte lijst */
          .od-punten { list-style: none; }
          .od-punten li { position: relative; padding: 9px 0 9px 30px; border-bottom: 1px solid #f0ebe0; font-size: 15px; color: #1f2937; }
          .od-punten li:last-child { border-bottom: none; padding-bottom: 0; }
          .od-punten li:first-child { padding-top: 0; }
          .od-punten li::before { content: ''; position: absolute; left: 2px; top: 15px; width: 14px; height: 8px; border-left: 2.5px solid ${GREEN}; border-bottom: 2.5px solid ${GREEN}; transform: rotate(-45deg); }
          .od-punten li:first-child::before { top: 6px; }
          .od-punten b { font-weight: 600; font-variant-numeric: tabular-nums; }

          /* Akkoord */
          .od-o .od-akkoord { scroll-margin-top: 20px; }
          .od-melding { background: #fff; border: 1px solid #e6dfd1; border-left: 4px solid ${NAVY}; border-radius: 14px; padding: 18px 20px; font-size: 15px; color: #374151; }
          .od-melding strong { color: ${NAVY}; }
          .od-printonly { display: none; }

          /* Contact */
          .od-contact-rij { display: flex; align-items: center; justify-content: space-between; gap: 20px; flex-wrap: wrap; }
          .od-contact-naam { font-family: ${SERIF}; font-size: 22px; font-weight: 500; color: ${NAVY}; line-height: 1.2; }
          .od-contact-sub { font-size: 14px; color: #6b7280; margin-top: 2px; }
          .od-o .od-contact-knoppen .od-btn { padding: 12px 18px; font-size: 15px; }
          .od-o .od-btn-licht { border-color: #d9d1c0; }
          .od-btn-navy { background: ${NAVY}; color: #fff; }

          /* Voet */
          .od-voet { margin-top: 64px; padding-top: 24px; border-top: 1px solid #ddd5c5; display: flex; justify-content: space-between; gap: 24px; flex-wrap: wrap; font-size: 13px; color: #6b7280; line-height: 1.8; }
          .od-voet-naam { font-family: ${SERIF}; font-size: 17px; font-weight: 500; color: ${NAVY}; }
          .od-voet a { text-decoration: none; }
          .od-voet-r { text-align: right; }
          .od-nb { white-space: nowrap; }

          /* Vaste tekenbalk (alleen telefoon, zie media query) */
          .od-balk { display: none; }

          @media (max-width: 600px) {
            .od-o { font-size: 15px; }
            .od-o-page { padding: 12px 12px 104px; }
            .od-cover { border-radius: 16px; padding: 22px 22px 28px; padding-top: max(22px, env(safe-area-inset-top)); }
            .od-cover-top { margin-bottom: 44px; }
            .od-cover-logo { height: 32px; }
            .od-cover-titel { font-size: 32px; }
            .od-cover-chips { gap: 8px; margin-top: 22px; }
            .od-cover-chip { padding: 9px 13px; }
            .od-cover-chip-v { font-size: 16px; }
            .od-cover-voor { margin-top: 30px; padding-top: 22px; flex-direction: column; align-items: stretch; gap: 22px; }
            .od-cover-naam { font-size: 23px; }
            .od-cover-meta { grid-template-columns: 1fr 1fr; gap: 12px 16px; }
            .od-cover-meta .od-breed { grid-column: 1 / -1; }
            .od-cover-actie .od-btn, .od-cover-status { width: 100%; justify-content: center; }
            .od-hfd { margin-top: 48px; }
            .od-hfd-kop { gap: 14px; margin-bottom: 18px; }
            .od-hfd-nr { font-size: 40px; min-width: 48px; }
            .od-hfd-titel { font-size: 24px; }
            .od-kaart { padding: 18px 16px; }
            .od-o .od-totals-box { width: 100%; }
            .od-o .od-wa-item { padding: 13px 16px; }
            .od-o .od-plan-rij { padding: 13px 16px; }
            .od-contact-rij { flex-direction: column; align-items: stretch; }
            .od-o .od-contact-knoppen .od-btn { flex: 1 1 30%; padding: 12px 10px; }
            .od-voet { flex-direction: column; gap: 12px; margin-top: 48px; }
            .od-voet-r { text-align: left; }

            .od-balk { display: flex; position: fixed; left: 0; right: 0; bottom: 0; z-index: 40; align-items: center; justify-content: space-between; gap: 12px; background: #fff; border-top: 1px solid #e6dfd1; box-shadow: 0 -6px 24px rgba(27,45,74,.10); padding: 10px 16px; padding-bottom: max(10px, env(safe-area-inset-bottom)); transition: transform .2s ease; }
            .od-balk[data-verborgen='1'] { transform: translateY(110%); }
            .od-o:has(.od-getekend) .od-balk { display: none; }
            .od-balk-k { font-size: 11px; color: #6b7280; line-height: 1.2; }
            .od-balk-v { font-size: 19px; font-weight: 800; color: ${NAVY}; font-variant-numeric: tabular-nums; line-height: 1.2; }
            .od-balk .od-btn { padding: 12px 22px; font-size: 16px; }
          }
          @media (prefers-reduced-motion: reduce) { .od-balk { transition: none; } }

          /* Printen / opslaan als PDF: A4, omslag op eigen pagina, niets klikbaars */
          @page { size: A4; margin: 14mm; }
          @media print {
            html, body { background: #fff !important; }
            .od-o { background: #fff; font-size: 10.5pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            .od-o-page { max-width: none; padding: 0; }
            .od-cover { border-radius: 0; min-height: 262mm; padding: 16mm 14mm; display: flex; flex-direction: column; break-after: page; page-break-after: always; }
            .od-cover-top { margin-bottom: auto; }
            .od-cover-voor { margin-top: 18mm; }
            .od-hfd { margin-top: 12mm; }
            .od-hfd:first-of-type { margin-top: 0; }
            .od-hfd-kop { break-after: avoid; page-break-after: avoid; break-inside: avoid; }
            .od-sub, .od-hfd-intro { break-after: avoid; page-break-after: avoid; }
            .od-regel, .od-plan-rij, .od-wa-item, .od-totals, .od-kaart, .od-melding, .od-bijlage-item, .od-voet, .od-getekend,
            .od-o .uo-rij, .od-o .uo-tbl tr { break-inside: avoid; page-break-inside: avoid; }
            .od-btn, .od-balk, .od-noprint, .od-sign-form, .od-pay,
            .kp-header, .kp-footer, .kp-terug, .kp-pdf-knop { display: none !important; }
            .od-printonly { display: block; }
            .od-akkoord:has(.od-getekend) .od-printonly { display: none; }
            .od-voet { margin-top: 8mm; padding-top: 4mm; break-before: avoid; page-break-before: avoid; }
            .od-hfd-slot { break-inside: avoid; page-break-inside: avoid; }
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
  return enige && enige.length <= 70 ? enige : 'Uw offerte van Ozvolt Elektrotechniek'
}

function Hoofdstuk({ nr, boven, titel, id, className, children }: {
  nr: number
  boven: string
  titel: string
  id?: string
  className?: string
  children: ReactNode
}) {
  return (
    <section id={id} className={`od-hfd${className ? ` ${className}` : ''}`}>
      <header className="od-hfd-kop">
        <span className="od-hfd-nr" aria-hidden="true">{String(nr).padStart(2, '0')}</span>
        <div>
          <div className="od-hfd-boven">{boven}</div>
          <h2 className="od-hfd-titel">{titel}</h2>
        </div>
      </header>
      {children}
    </section>
  )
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
  const fmtDatum = (d: any) => new Date(d).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Amsterdam' })
  const datum = o.datum ? fmtDatum(o.datum) : null
  const geldigTot = o.geldig_tot ? fmtDatum(o.geldig_tot) : null
  const isGeaccepteerd = !!o.accepted_at || o.status === 'geaccepteerd'
  // Vervangen door een nieuwere versie of verlopen: alleen nog ter inzage, niet meer te tekenen
  const isVervangen = !isGeaccepteerd && o.status === 'vervangen'
  const isVerlopen = !isGeaccepteerd && o.status === 'verlopen'
  const kanTekenen = !isGeaccepteerd && !isVervangen && !isVerlopen
  const klantNaam = tekst(o.klant_naam)
  const klantAdres = tekst(o.klant_adres)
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
  const toonInvestering = regels.length > 0 || opties.length > 0
  const toonVoorwaarden = waItems.length > 0 || bijlagen.length > 0 || heeftBedrag || !!geldigTot
  let teller = 0
  const volgende = () => ++teller

  const statusTekst = isVervangen
    ? 'Deze offerte is vervangen door een nieuwere versie en kan niet meer worden ondertekend. De actuele offerte vindt u in uw klantportaal.'
    : isVerlopen
    ? 'De geldigheid van deze offerte is verstreken. Neem contact met ons op als u de offerte alsnog wilt laten uitvoeren.'
    : isGeaccepteerd
    ? 'Dank voor uw akkoord. Wij nemen contact met u op om de werkzaamheden in te plannen.'
    : null

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: OD_CSS + OD_OFFERTE_CSS }} />
      <div className="od od-o">
        <div className="od-o-page">

          {/* Omslag */}
          <header className="od-cover">
            <div className="od-cover-top">
              <img src={`${SITE}/logo-wit.png?v=3`} alt="Ozvolt Elektrotechniek" className="od-cover-logo" />
              <span className="od-cover-nr">{offerteNr}</span>
            </div>

            <div>
              <div className="od-cover-boven">Persoonlijke offerte</div>
              <h1 className="od-cover-titel">{omslagTitel(regels)}</h1>

              <div className="od-cover-chips">
                {heeftBedrag && (
                  <div className="od-cover-chip">
                    <span className="od-cover-chip-k">Totaal incl. btw</span>
                    <span className="od-cover-chip-v">{formatEuro(totalen.inclBtw)}</span>
                  </div>
                )}
                {geldigTot && (
                  <div className="od-cover-chip">
                    <span className="od-cover-chip-k">Geldig tot</span>
                    <span className="od-cover-chip-v">{geldigTot}</span>
                  </div>
                )}
                {is5050 && heeftBedrag && (
                  <div className="od-cover-chip">
                    <span className="od-cover-chip-k">Betaling</span>
                    <span className="od-cover-chip-v">50% bij start, 50% na oplevering</span>
                  </div>
                )}
              </div>

              {statusTekst && <p className="od-cover-tekst">{statusTekst}</p>}

              <div className="od-cover-voor">
                <div>
                  {klantNaam && (
                    <>
                      <div className="od-cover-voor-k">Voorstel voor</div>
                      <div className="od-cover-naam">{klantNaam}</div>
                    </>
                  )}
                  <dl className="od-cover-meta">
                    <div><dt>Offertenummer</dt><dd>{offerteNr}</dd></div>
                    {datum && <div><dt>Datum</dt><dd>{datum}</dd></div>}
                    {geldigTot && <div><dt>Geldig tot</dt><dd>{geldigTot}</dd></div>}
                    {klantAdres && <div className="od-breed"><dt>Adres</dt><dd>{klantAdres}</dd></div>}
                  </dl>
                </div>
                <div className="od-cover-actie">
                  {isVervangen ? (
                    <span className="od-cover-status">Vervangen</span>
                  ) : isVerlopen ? (
                    <span className="od-cover-status">Verlopen</span>
                  ) : isGeaccepteerd ? (
                    <span className="od-cover-status ok"><IcoonCheck /> Getekend</span>
                  ) : (
                    <a href="#akkoord" className="od-btn od-btn-groen">Bekijk en teken <IcoonPijl /></a>
                  )}
                </div>
              </div>
            </div>
          </header>

          {/* Uw situatie: de uitgangspunten waarop de offerte is gebaseerd */}
          {toonSituatie && (
            <Hoofdstuk nr={volgende()} boven="Uw situatie" titel="Waar deze offerte van uitgaat">
              <UitgangspuntenOptiesWeergave items={uitgangspunten} btwPct={btwPct} toon="uitgangspunten" />
            </Hoofdstuk>
          )}

          {/* Uw investering: regels, totalen en losse opties */}
          {toonInvestering && (
            <Hoofdstuk nr={volgende()} boven="Uw investering" titel="Werkzaamheden en prijs">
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
                      <div className="od-tot-row"><span className="od-tot-l">Subtotaal excl. btw</span><span className="od-tot-v">{formatEuro(totalen.subtotaal)}</span></div>
                      {totalen.korting > 0 && (
                        <div className="od-tot-row">
                          <span className="od-tot-l" style={{ color: GREEN }}>Korting</span>
                          <span className="od-tot-v" style={{ color: GREEN }}>− {formatEuro(totalen.korting)}</span>
                        </div>
                      )}
                      <div className="od-tot-row"><span className="od-tot-l">Btw {btwPct}%</span><span className="od-tot-v">{formatEuro(totalen.btw)}</span></div>
                      <div className="od-tot-final">
                        <span className="od-l">Totaal incl. btw</span>
                        <span className="od-v">{formatEuro(totalen.inclBtw)}</span>
                      </div>
                    </div>
                  </div>
                </>
              )}

              {opties.length > 0 && (
                <>
                  <h3 className="od-sub">Opties (niet in het totaal)</h3>
                  <UitgangspuntenOptiesWeergave items={opties} btwPct={btwPct} toon="opties" />
                </>
              )}
            </Hoofdstuk>
          )}

          {/* Inbegrepen en voorwaarden: werkafspraken, betaling, geldigheid, bijlagen */}
          {toonVoorwaarden && (
            <Hoofdstuk nr={volgende()} boven="Inbegrepen en voorwaarden" titel="Afspraken, betaling en geldigheid">
              {waItems.length > 0 && (
                <>
                  <h3 className="od-sub">Wie doet wat</h3>
                  <div className="od-wa-lijst">
                    {waItems.map((item: any, i: number) => (
                      <div className="od-wa-item" key={i}>
                        <div>
                          {tekst(item.omschrijving) && <div style={{ fontWeight: 600, fontSize: 14, color: '#0f172a' }}>{item.omschrijving}</div>}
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
                  <h3 className="od-sub">Betaling</h3>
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

              <h3 className="od-sub">Voorwaarden</h3>
              <div className="od-kaart">
                <ul className="od-punten">
                  {geldigTot && <li>Deze offerte is geldig tot <b>{geldigTot}</b>.</li>}
                  {heeftBedrag && <li>Alle bedragen in het totaal zijn inclusief {btwPct}% btw.</li>}
                  {opties.length > 0 && <li>Opties zijn niet in het totaal opgenomen en voeren wij alleen uit na overleg met u.</li>}
                  <li>Op al onze werkzaamheden zijn onze algemene voorwaarden van toepassing.</li>
                </ul>
              </div>

              {bijlagen.length > 0 && (
                <>
                  <h3 className="od-sub">Bijlagen</h3>
                  <div className="od-bijlagen-list">
                    {bijlagen.map((b: any, i: number) => (
                      <a key={i} href={b.url} target="_blank" rel="noreferrer" className="od-bijlage-item">
                        <Icon name="pdf" size={20} className="od-bijlage-icon" />
                        <span className="od-bijlage-naam">{tekst(b.naam) || `Bijlage ${i + 1}`}</span>
                        {tekst(b.type) && <span className="od-bijlage-type">{b.type}</span>}
                      </a>
                    ))}
                  </div>
                </>
              )}
            </Hoofdstuk>
          )}

          {/* Akkoord */}
          <Hoofdstuk
            nr={volgende()}
            id="akkoord"
            className="od-akkoord"
            boven="Akkoord"
            titel={isVervangen ? 'Deze offerte is vervangen' : isVerlopen ? 'Deze offerte is verlopen' : isGeaccepteerd ? 'Uw akkoord is ontvangen' : 'Online ondertekenen'}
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
              <>
                <p className="od-hfd-intro">{isGeaccepteerd ? 'U bent akkoord gegaan met:' : 'Met uw handtekening gaat u akkoord met:'}</p>
                <div className="od-kaart" style={{ marginBottom: 20 }}>
                  <ul className="od-punten">
                    <li>Offerte <b>{offerteNr}</b>{datum ? ` van ${datum}` : ''}</li>
                    {heeftBedrag && <li>Totaalbedrag <b>{formatEuro(totalen.inclBtw)}</b> incl. {btwPct}% btw</li>}
                    {!isGeaccepteerd && geldigTot && <li>Geldig tot <b>{geldigTot}</b></li>}
                    {heeftBedrag && (is5050
                      ? <li>Betaling in twee termijnen: <b>{formatEuro(termijn1)}</b> bij start en <b>{formatEuro(termijn2)}</b> na oplevering</li>
                      : <li>Betaling na oplevering van de werkzaamheden</li>)}
                  </ul>
                </div>
                {tekenen}
                {kanTekenen && (
                  <p className="od-printonly od-klein">
                    Ondertekenen kan online via de link die u van ons heeft ontvangen.
                  </p>
                )}
                {isGeaccepteerd && getekendOp && tekst(o.accepted_name) && (
                  <p className="od-printonly od-klein">Ondertekend door {o.accepted_name} op {getekendOp}.</p>
                )}
              </>
            )}
          </Hoofdstuk>

          {/* Contact + voet blijven bij het printen bij elkaar */}
          <div className="od-hfd-slot">
          <Hoofdstuk nr={volgende()} boven="Contact" titel="Vragen over deze offerte?">
            <div className="od-kaart od-contact-rij">
              <div>
                <div className="od-contact-naam">Ahmet van Ozvolt Elektrotechniek</div>
                <div className="od-contact-sub">
                  <a href={`tel:${OZVOLT_TEL}`} className="od-nb" style={{ textDecoration: 'none' }}>+31 6 44 99 87 89</a> · <a href={mailLink} style={{ textDecoration: 'none' }}>{OZVOLT_MAIL}</a>
                </div>
              </div>
              <div className="od-contact-knoppen">
                <a href={`tel:${OZVOLT_TEL}`} className="od-btn od-btn-navy"><IcoonTelefoon /> Bellen</a>
                <a href={waLink} className="od-btn od-btn-licht"><IcoonWhatsApp /> WhatsApp</a>
                <a href={mailLink} className="od-btn od-btn-licht"><IcoonMail /> Mail</a>
              </div>
            </div>
          </Hoofdstuk>

          {/* Voet: bedrijfsgegevens */}
          <footer className="od-voet">
            <div>
              <div className="od-voet-naam">{BEDRIJF.naam}</div>
              <div>KvK 99837366 · Btw NL005413208B33</div>
              {BEDRIJF.iban && <div>IBAN <span className="od-nb">{ibanLeesbaar()}</span></div>}
            </div>
            <div className="od-voet-r">
              <div><a href={`tel:${OZVOLT_TEL}`} className="od-nb">+31 6 44 99 87 89</a></div>
              <div><a href={`mailto:${OZVOLT_MAIL}`}>{OZVOLT_MAIL}</a></div>
              <div><a href="https://ozvoltelektro.nl">ozvoltelektro.nl</a></div>
            </div>
          </footer>
          </div>

          {onderaan && <div className="od-noprint">{onderaan}</div>}
        </div>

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
