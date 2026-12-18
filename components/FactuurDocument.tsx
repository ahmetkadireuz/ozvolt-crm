import { OPENBARE_PAGINAS, bedrijfAdres } from '@/lib/bedrijf'
import type { ReactNode } from 'react'
import { formatEuro } from '@/lib/utils'
import { maakKlantBlok, type KlantBlok } from '@/lib/klant-zakelijk'
import KopieerKnop from '@/components/KopieerKnop'
import OzvoltLogo from '@/components/OzvoltLogo'
import { OD_CSS, OD_OFFERTE_CSS, IcoonCheck, IcoonPijl, IcoonTelefoon, IcoonWhatsApp, IcoonMail } from '@/components/OfferteDocument'

// Factuur zoals de klant hem ziet in het klantportaal, in dezelfde huisstijl als de offerte
// (website: Outfit, navy, blauw accent). Tikkie is de eerste betaaloptie, de bankoverschrijving
// (IBAN + EPC-QR) de tweede. De opbouw: donkere omslag, werkzaamheden en prijs, betalen, contact, voet.

const TIKKIE = '#413f80'
const TIKKIE_LOGO = '/tikkie-logo.png'
const OZVOLT_TEL = '+31644998789'
const OZVOLT_TEL_LEESBAAR = '06 44 99 87 89'
const OZVOLT_WA = '31644998789'
const OZVOLT_MAIL = 'financien@ozvoltelektro.nl'
const INK = '#1C2A44'
const STEEL = '#52708E'
const SKY = '#9DB8D3'
const ACCENT = '#3E8EDE'
const ACCENT_DONKER = '#2A6FB5'
const ACCENT_LICHT = '#8EC1F0'
const MIST = '#F4F6F9'
const LINE = '#E3E8EE'

const CSS = `
  .od-f .od-cover-status.laat { background: #FDEEEC; color: #B42318; }
  .od-f .od-stat dd.laat { color: #FFB4A9; }

  /* Betaalkaarten */
  .od-betaal { display: grid; gap: 16px; }
  .od-termijn { color: ${ACCENT_DONKER}; font-size: 11px; margin: 0 0 12px; }
  .od-termijn-blok + .od-termijn-blok { margin-top: 36px; }
  .od-tikkie { background: #fff; border: 1px solid ${LINE}; border-radius: 22px; padding: 28px; display: flex; gap: 28px; align-items: center; box-shadow: 0 24px 60px -30px rgba(28,42,68,.35); }
  .od-tikkie-main { flex: 1; min-width: 0; }
  .od-tikkie-kop { display: flex; align-items: center; gap: 12px; }
  .od-tikkie-logo { width: 40px; height: 40px; flex-shrink: 0; display: block; }
  .od-kaart-titel { font-size: 22px; font-weight: 600; letter-spacing: -.02em; color: ${INK}; line-height: 1.2; }
  .od-kaart-tekst { margin-top: 8px; font-size: 15px; color: ${STEEL}; line-height: 1.6; max-width: 440px; }
  .od-pil-tikkie { background: ${TIKKIE}; color: #fff; margin-top: 20px; }
  .od-pil-tikkie:hover { background: #36346b; }
  .od-pil-rabo { background: #cc0066; }
  .od-pil-rabo:hover { background: #a80054; }
  .od-pil-logo { width: 24px; height: 24px; flex-shrink: 0; display: block; }
  .od-voordelen { display: flex; gap: 8px 18px; flex-wrap: wrap; margin-top: 14px; font-size: 14px; color: ${STEEL}; }
  .od-voordelen span { display: inline-flex; align-items: center; gap: 6px; }
  .od-voordelen svg { color: ${ACCENT}; width: 15px; height: 15px; }
  .od-qr { width: 156px; flex-shrink: 0; text-align: center; }
  .od-qr-img { background: #fff; border: 1px solid ${LINE}; border-radius: 16px; padding: 10px; line-height: 0; }
  .od-qr-img svg { width: 100%; height: auto; }
  .od-qr-tekst { font-size: 13px; color: ${STEEL}; margin-top: 8px; line-height: 1.4; }

  .od-of { display: flex; align-items: center; gap: 14px; margin: 4px 0; font-size: 11px; font-weight: 600; color: ${STEEL}; text-transform: uppercase; letter-spacing: .14em; }
  .od-of::before, .od-of::after { content: ''; flex: 1; height: 1px; background: ${LINE}; }

  .od-bank { background: #fff; border: 1px solid ${LINE}; border-radius: 22px; padding: 28px; display: flex; gap: 28px; align-items: flex-start; }
  .od-bank-main { flex: 1; min-width: 0; }
  .od-bank-kop { display: flex; align-items: center; gap: 14px; margin-bottom: 18px; }
  .od-bank-icoon { width: 44px; height: 44px; border-radius: 50%; border: 2px solid ${INK}; color: ${INK}; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
  .od-bank-sub { font-size: 14px; color: ${STEEL}; margin-top: 2px; }
  .od-bank-lijst { border: 1px solid ${LINE}; border-radius: 16px; overflow: hidden; }
  .od-bank-rij { display: grid; grid-template-columns: 140px 1fr auto; align-items: center; gap: 12px; padding: 12px 16px; }
  .od-bank-rij + .od-bank-rij { border-top: 1px solid ${LINE}; }
  .od-bank-label { font-size: 14px; color: ${STEEL}; }
  .od-bank-waarde { font-size: 16px; font-weight: 600; color: ${INK}; font-variant-numeric: tabular-nums; word-break: break-word; }
  .od-bank-waarde.iban { letter-spacing: .03em; white-space: nowrap; }
  .od-kopieer { flex-shrink: 0; white-space: nowrap; background: #fff; border: 1px solid ${LINE}; color: ${INK}; border-radius: 999px; padding: 7px 14px; font-size: 13px; font-weight: 500; cursor: pointer; font-family: inherit; min-width: 88px; }
  .od-kopieer:hover { background: ${MIST}; }
  .od-bank-noot { display: flex; gap: 8px; align-items: flex-start; font-size: 14px; color: ${STEEL}; margin-top: 14px; line-height: 1.5; }
  .od-bank-noot svg { flex-shrink: 0; margin-top: 2px; color: ${ACCENT}; }

  .od-betaald { display: flex; align-items: center; gap: 14px; background: #fff; border: 1px solid ${LINE}; border-radius: 22px; padding: 22px 26px; font-weight: 600; font-size: 17px; color: ${INK}; }
  .od-betaald-icoon { width: 44px; height: 44px; border-radius: 50%; background: rgba(62,142,222,.1); color: ${ACCENT_DONKER}; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
  .od-extra { margin-top: 16px; display: flex; flex-direction: column; gap: 10px; }
  .od-f .kp-btn { border-radius: 999px; }

  @media (max-width: 600px) {
    .od-tikkie, .od-bank { padding: 22px 20px; border-radius: 20px; }
    .od-tikkie .od-pil { width: 100%; }
    .od-qr { display: none; } /* op de telefoon tik je gewoon op de knop */
    .od-bank-rij { grid-template-columns: 1fr auto; row-gap: 2px; padding: 11px 14px; }
    .od-bank-label { grid-column: 1 / -1; font-size: 13px; }
    .od-bank-waarde { font-size: 15px; }
    .od-bank-waarde { min-width: 0; }
    .od-bank-waarde.iban { letter-spacing: 0; white-space: normal; }
    .od-kopieer { min-width: 0; }
  }
  @media print {
    .od-tikkie, .od-of, .od-kopieer, .od-extra { display: none !important; }
    .od-bank { break-inside: avoid; }
  }
`

type Regel = { omschrijving: string; beschrijving?: string; aantal: number; prijs: number }

export type Termijn = {
  titel?: string
  bedrag: number
  epcQr: string | null
  tikkieUrl: string | null
  tikkieQr: string | null
}

function Sectie({ boven, titel, accent, intro, id, mist, children }: {
  boven: string; titel: string; accent: string; intro?: ReactNode; id?: string; mist?: boolean; children: ReactNode
}) {
  return (
    <section id={id} className={`od-hfd${mist ? ' od-hfd-mist' : ''}`} style={id ? { scrollMarginTop: 16 } : undefined}>
      <div className="od-wrap">
        <div className="od-mono od-eyebrow">{boven}</div>
        <h2 className="od-hfd-titel">{titel} <span>{accent}</span></h2>
        {intro && <p className="od-hfd-intro">{intro}</p>}
        <div className="od-hfd-inhoud">{children}</div>
      </div>
    </section>
  )
}

export default function FactuurDocument({ f, regels, totalen, iban, tenaamstelling, termijnen, extra, onderaan, betaalSoort = 'tikkie' }: {
  /** Welke knop: Tikkie (standaard) of de eigen iDEAL | Wero-betaallink (Rabo Smart Pay) */
  betaalSoort?: 'tikkie' | 'rabo'
  f: any
  regels: Regel[]
  totalen: { sub: number; btw: number; totaal: number }
  iban: string | null
  tenaamstelling: string
  termijnen: Termijn[]
  extra?: (i: number) => ReactNode
  onderaan?: ReactNode
}) {
  const btwPct = Number(f.btw_pct ?? 21)
  const isBetaald = f.status === 'betaald'
  const fmtDatum = (d: any) => new Date(d).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Amsterdam' })
  const fmtKort = (d: any) => new Date(d).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Amsterdam' }).replace('.', '')
  const verval = new Date(f.factuurdatum)
  verval.setDate(verval.getDate() + (Number(f.betalingstermijn) || 14))
  const teLaat = !isBetaald && (f.status === 'te_laat' || verval < new Date())
  // Adresblok: door de server gezet (f.klant_blok, zie lib/klant-gegevens.ts); anders naam + locatie
  const blok: KlantBlok = f.klant_blok ?? maakKlantBlok({ naam: f.klant_naam, locatie: f.klant_locatie })
  const zakelijk = blok.zakelijk
  const klantNaam = String(blok.naam || f.klant_naam || '').trim()
  const klantAdres = blok.adresRegels.join(', ')
  const fmtAantal = (n: any) => Number(n).toLocaleString('nl-NL', { maximumFractionDigits: 2 })
  const eersteTikkie = termijnen.length === 1 ? termijnen[0].tikkieUrl : null
  const rabo = betaalSoort === 'rabo'
  const naam = rabo ? 'iDEAL | Wero' : 'Tikkie'
  const doel = rabo ? undefined : '_blank'
  const waLink = `https://wa.me/${OZVOLT_WA}?text=${encodeURIComponent(`Hallo Ozvolt, ik heb een vraag over factuur ${f.factuurnummer}.`)}`
  const mailLink = `mailto:${OZVOLT_MAIL}?subject=${encodeURIComponent(`Vraag over factuur ${f.factuurnummer}`)}`

  const coverTekst = isBetaald
    ? 'Hartelijk dank voor uw betaling. Hieronder vindt u de factuur nog eens terug.'
    : eersteTikkie
      ? `Hartelijk dank voor uw opdracht. Met ${naam} betaalt u in een paar seconden met de app van uw eigen bank.`
      : 'Hartelijk dank voor uw opdracht. Hieronder vindt u de factuur en de gegevens om te betalen.'

  const stats = [
    zakelijk && { k: 'Totaal excl. btw', v: formatEuro(totalen.sub) },
    { k: `${isBetaald ? 'Betaald' : 'Te betalen'} incl. ${btwPct}% btw`, v: formatEuro(totalen.totaal) },
    !isBetaald && { k: teLaat ? 'Vervallen op' : 'Te betalen vóór', v: fmtKort(verval), laat: teLaat },
    { k: 'Factuurdatum', v: fmtKort(f.factuurdatum) },
  ].filter(Boolean) as { k: string; v: string; laat?: boolean }[]

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: OD_CSS + OD_OFFERTE_CSS + CSS }} />
      <div className="od od-o od-f">

        {/* Omslag */}
        <header className="od-cover">
          <div className="od-wrap">
            <div className="od-cover-top">
              <OzvoltLogo variant="neg" size={32} />
              <span className="od-mono od-cover-nr">{f.factuurnummer}</span>
            </div>
            <div>
              <div className="od-mono od-cover-boven">Factuur</div>
              <h1 className="od-cover-titel">
                Factuur {f.factuurnummer}
                <br />
                <span>{isBetaald ? 'Betaald, dank u.' : klantNaam ? `voor ${klantNaam}` : 'Openstaand'}</span>
              </h1>
              <p className="od-cover-tekst">{coverTekst}</p>

              <div className="od-cover-acties">
                {isBetaald ? (
                  <span className="od-cover-status ok"><IcoonCheck /> Betaald</span>
                ) : (
                  <>
                    {eersteTikkie ? (
                      <a href={eersteTikkie} target={doel} rel="noopener noreferrer" className="od-pil od-pil-wit">Betalen met {naam} <IcoonPijl /></a>
                    ) : (
                      <a href="#betalen" className="od-pil od-pil-wit">Naar betalen <IcoonPijl /></a>
                    )}
                    {teLaat && <span className="od-cover-status laat">Vervaldatum verstreken</span>}
                  </>
                )}
              </div>

              <dl className="od-cover-meta">
                {klantNaam && <div><dt className="od-mono">Factuur aan</dt><dd>{klantNaam}</dd></div>}
                {blok.tav && <div><dt className="od-mono">T.a.v.</dt><dd>{blok.tav}</dd></div>}
                <div><dt className="od-mono">Factuurnummer</dt><dd>{f.factuurnummer}</dd></div>
                <div><dt className="od-mono">Betalingstermijn</dt><dd>{Number(f.betalingstermijn) || 14} dagen</dd></div>
                {klantAdres && <div><dt className="od-mono">Adres</dt><dd>{klantAdres}</dd></div>}
                {blok.kvk && <div><dt className="od-mono">KvK</dt><dd>{blok.kvk}</dd></div>}
                {blok.btw && <div><dt className="od-mono">Btw-nummer</dt><dd>{blok.btw}</dd></div>}
              </dl>

              <dl className="od-stats" style={{ ['--od-n' as any]: stats.length }}>
                {stats.map(s => (
                  <div className="od-stat" key={s.k}>
                    <dt className="od-mono">{s.k}</dt>
                    <dd className={s.laat ? 'laat' : undefined}>{s.v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </header>

        {/* Werkzaamheden en prijs */}
        <Sectie boven="Gefactureerd" titel="Werkzaamheden" accent="en prijs.">
          <div className="od-regels">
            <div className="od-regel od-regel-kop">
              <span>Omschrijving</span><span className="od-r">Aantal</span><span className="od-r">Stukprijs</span><span className="od-r">Totaal</span>
            </div>
            {regels.map((r, i) => (
              <div className="od-regel" key={i}>
                <div>
                  <div className="od-regel-titel">{String(r.omschrijving ?? '').trim() || 'Werkzaamheden'}</div>
                  {r.beschrijving && <div className="od-regel-sub">{r.beschrijving}</div>}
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
              <div className="od-tot-row"><span className="od-tot-l" style={zakelijk ? { fontWeight: 700 } : undefined}>{zakelijk ? 'Totaal excl. btw' : 'Subtotaal excl. btw'}</span><span className="od-tot-v" style={zakelijk ? { fontWeight: 700 } : undefined}>{formatEuro(totalen.sub)}</span></div>
              <div className="od-tot-row"><span className="od-tot-l">Btw {btwPct}%</span><span className="od-tot-v">{formatEuro(totalen.btw)}</span></div>
              <div className="od-tot-final">
                <span className="od-l od-mono">{isBetaald ? 'Betaald' : 'Te betalen'} incl. btw</span>
                <span className="od-v">{formatEuro(totalen.totaal)}</span>
              </div>
            </div>
          </div>
        </Sectie>

        {/* Betalen */}
        <Sectie
          id="betalen"
          mist
          boven="Betalen"
          titel={isBetaald ? 'Deze factuur' : 'Betalen,'}
          accent={isBetaald ? 'is betaald.' : 'zo gaat het.'}
          intro={isBetaald ? undefined : `Graag vóór ${fmtDatum(verval)}.`}
        >
          {isBetaald ? (
            <div className="od-betaald"><span className="od-betaald-icoon"><IcoonCheck /></span> Deze factuur is betaald. Hartelijk dank.</div>
          ) : termijnen.map((t, i) => (
            <div key={i} className="od-termijn-blok">
              {t.titel && <div className="od-mono od-termijn">{t.titel} · {formatEuro(t.bedrag)}</div>}
              <div className="od-betaal">
                {t.tikkieUrl && (
                  <div className="od-tikkie">
                    <div className="od-tikkie-main">
                      <div className="od-tikkie-kop">
                        {!rabo && <img src={TIKKIE_LOGO} alt="Tikkie" className="od-tikkie-logo" />}
                        <div className="od-kaart-titel">Betalen met {naam}</div>
                      </div>
                      <p className="od-kaart-tekst">{rabo
                        ? 'U betaalt veilig via de betaalpagina van de Rabobank met de app van uw eigen bank. Uw betaling wordt direct verwerkt.'
                        : 'Eén tik en u betaalt veilig met de app van uw eigen bank. Uw betaling wordt direct verwerkt.'}</p>
                      <a href={t.tikkieUrl} target={doel} rel="noopener noreferrer" className={`od-pil od-pil-tikkie${rabo ? ' od-pil-rabo' : ''}`}>
                        {!rabo && <img src={TIKKIE_LOGO} alt="" className="od-pil-logo" />} Betaal {formatEuro(t.bedrag)} met {naam}
                      </a>
                      <div className="od-voordelen">
                        <span><IcoonCheck /> Alle banken</span>
                        <span><IcoonCheck /> Direct verwerkt</span>
                        {rabo && <span><IcoonCheck /> Via Rabobank</span>}
                      </div>
                    </div>
                    {t.tikkieQr && (
                      <div className="od-qr">
                        <div className="od-qr-img" dangerouslySetInnerHTML={{ __html: t.tikkieQr }} />
                        <div className="od-qr-tekst">Of scan met uw telefoon</div>
                      </div>
                    )}
                  </div>
                )}

                {t.tikkieUrl && iban && <div className="od-of">of maak het zelf over</div>}

                {iban && (
                  <div className="od-bank">
                    <div className="od-bank-main">
                      <div className="od-bank-kop">
                        <div className="od-bank-icoon"><IcoonBank /></div>
                        <div>
                          <div className="od-kaart-titel">{t.tikkieUrl ? 'Zelf overmaken' : 'Betalen via uw bank-app'}</div>
                          <div className="od-bank-sub">Binnen enkele seconden bij ons binnen.</div>
                        </div>
                      </div>
                      <div className="od-bank-lijst">
                        <BankRij label="IBAN" waarde={iban} kopie={iban.replace(/\s+/g, '')} mono />
                        <BankRij label="Ten name van" waarde={tenaamstelling} kopie={tenaamstelling} />
                        <BankRij label="Bedrag" waarde={formatEuro(t.bedrag)} kopie={t.bedrag.toFixed(2).replace('.', ',')} />
                        <BankRij label="Omschrijving" waarde={f.factuurnummer} kopie={f.factuurnummer} />
                      </div>
                      <p className="od-bank-noot"><IcoonInfo /> Vermeld de omschrijving, dan verwerken we uw betaling automatisch.</p>
                    </div>
                    {/* Eén QR-code per factuur: met Tikkie alleen die van Tikkie, anders de bank-QR */}
                    {t.epcQr && !t.tikkieUrl && (
                      <div className="od-qr">
                        <div className="od-qr-img" dangerouslySetInnerHTML={{ __html: t.epcQr }} />
                        <div className="od-qr-tekst">Scan met de app van uw bank</div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {extra && <div className="od-extra">{extra(i)}</div>}
            </div>
          ))}
        </Sectie>

        {/* Contact */}
        <section className="od-hfd">
          <div className="od-wrap">
            <div className="od-cta">
              <div>
                <div className="od-mono" style={{ color: ACCENT_LICHT }}>Contact</div>
                <h2 className="od-cta-titel" style={{ marginTop: 20 }}>Vragen over <span>deze factuur?</span></h2>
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

        {/* Voet */}
        <footer className="od-voet">
          <div className="od-wrap od-voet-rij">
            <div>
              <div className="od-voet-naam">Ozvolt Elektrotechniek</div>
              <div>KvK 99837366 · Btw NL005413208B33</div>
              {bedrijfAdres() && <div>{bedrijfAdres()}</div>}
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

        {onderaan && <div className="od-wrap od-noprint od-onderaan">{onderaan}</div>}
      </div>
    </>
  )
}

function BankRij({ label, waarde, kopie, mono }: { label: string; waarde: string; kopie: string; mono?: boolean }) {
  return (
    <div className="od-bank-rij">
      <span className="od-bank-label">{label}</span>
      <span className={`od-bank-waarde${mono ? ' iban' : ''}`}>{waarde}</span>
      <KopieerKnop waarde={kopie} label={label} className="od-kopieer" />
    </div>
  )
}

function IcoonBank() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 10h18M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18M12 3l9 5H3l9-5z" /></svg>
}
function IcoonInfo() {
  return <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" /></svg>
}
