export const dynamic = 'force-dynamic'
export const revalidate = 0

import { redirect } from 'next/navigation'
import Link from 'next/link'
import { getKlantSessie } from '@/lib/klant-sessie'
import { sql, formatEuro } from '@/lib/db'
import { ensureProjectbeheerTables } from '@/lib/projectbeheer'
import Icon from '@/components/Icon'
import ToelichtingTekst from '@/components/ToelichtingTekst'
import { isMeerregelig } from '@/lib/tekst'
import { isCorrectieRegel } from '@/lib/utils'
import { ensureFactuurKolommen } from '@/lib/facturen'
import { ensureBetaalKolommen, betaalLinkVoorFactuur } from '@/lib/betaalprovider'
import { ensureKlantKolommen } from '@/lib/klant-gegevens'

type Regel = { aantal: number; prijs: number }

function totaalOfferte(o: { regels: Regel[]; korting_pct: number; btw_pct: number }) {
  const sub = o.regels.reduce((s, r) => s + Number(r.aantal) * Number(r.prijs), 0)
  // korting_pct bevat een bedrag in euro's (zie RegelEditor), geen percentage
  return Math.max(0, sub - Number(o.korting_pct ?? 0)) * (1 + o.btw_pct / 100)
}
function totaalFactuur(f: { regels: Regel[]; btw_pct: number }) {
  const sub = f.regels.reduce((s, r) => s + Number(r.aantal) * Number(r.prijs), 0)
  return sub * (1 + f.btw_pct / 100)
}

function badgeKlasse(status: string): string {
  const s = status.toLowerCase()
  if (['betaald', 'geaccepteerd', 'afgerond'].includes(s)) return 'kp-badge-green'
  if (['te_laat', 'te laat', 'verlopen', 'geweigerd', 'geannuleerd'].includes(s)) return 'kp-badge-red'
  if (s === 'vervangen') return 'kp-badge-grey'
  if (['gepland', 'gestuurd', 'verzonden'].includes(s)) return 'kp-badge-blue'
  if (['bezig', 'in_behandeling'].includes(s)) return 'kp-badge-purple'
  if (['nieuw', 'concept', 'openstaand', 'verstuurd'].includes(s)) return 'kp-badge-amber'
  return 'kp-badge-grey'
}

function statusLabel(s: string) {
  const m: Record<string, string> = {
    nieuw: 'Nieuw',
    in_behandeling: 'In behandeling',
    gepland: 'Gepland',
    bezig: 'In uitvoering',
    afgerond: 'Afgerond',
    geannuleerd: 'Geannuleerd',
    concept: 'Wacht op uw akkoord',
    gestuurd: 'Wacht op uw akkoord',
    geaccepteerd: 'Geaccepteerd',
    geweigerd: 'Geweigerd',
    verlopen: 'Verlopen',
    vervangen: 'Vervangen',
    verstuurd: 'Verstuurd',
    betaald: 'Betaald',
    te_laat: 'Te laat',
    openstaand: 'Openstaand',
  }
  return m[s.toLowerCase()] ?? s.replace(/_/g, ' ')
}

export default async function KlantDashboard() {
  const klantId = await getKlantSessie()
  if (!klantId) redirect('/klant/geen-toegang')

  await ensureProjectbeheerTables()
  await ensureFactuurKolommen()
  await ensureBetaalKolommen()
  await ensureKlantKolommen()

  const [klantRows, klussen, offertes, facturen, werkafspraken, rapporten, documenten] = await Promise.all([
    sql`SELECT naam, email, telefoon, locatie, type, contactpersoon FROM klanten WHERE id = ${klantId}`,
    sql`SELECT id, type_werk, omschrijving, status, aangemaakt_op FROM klussen WHERE klant_id = ${klantId} ORDER BY aangemaakt_op DESC`,
    sql`SELECT id, klus_id, offertenummer, status, datum, regels, korting_pct, btw_pct, wa_items, bijlagen FROM offertes WHERE klant_id = ${klantId} AND status NOT IN ('concept', 'vervangen') ORDER BY datum DESC`,
    sql`SELECT * FROM facturen WHERE klant_id = ${klantId} AND status NOT IN ('concept', 'vervallen') AND factuurnummer IS NOT NULL ORDER BY factuurdatum DESC, id DESC`,
    sql`SELECT id, afspraaknummer, status, datum, titel, afspraken FROM werkafspraken WHERE klant_id = ${klantId} AND jsonb_array_length(afspraken) > 0 ORDER BY datum DESC`,
    sql`SELECT id, klus_id, titel, aangemaakt_op, getekend_op FROM opleveringsrapporten WHERE klant_id = ${klantId} ORDER BY aangemaakt_op DESC`,
    sql`SELECT id, naam, url, aangemaakt_op FROM groenverklaringen WHERE klant_id = ${klantId} ORDER BY aangemaakt_op DESC`,
  ])

  const klant = klantRows[0]
  if (!klant) redirect('/klant/geen-toegang')

  const klussenIds = klussen.map((k: any) => k.id)
  const portaalPuntenMap: Record<number, any[]> = {}
  if (klussenIds.length > 0) {
    try {
      const pp = await sql`SELECT id, portaal_punten FROM klussen WHERE id = ANY(${klussenIds})`
      for (const row of pp) {
        portaalPuntenMap[row.id] = Array.isArray(row.portaal_punten) ? row.portaal_punten : []
      }
    } catch { /* kolom mist */ }
  }

  const totaalOpen = facturen
    .filter((f: any) => f.status !== 'betaald')
    .reduce((s: number, f: any) => s + totaalFactuur(f), 0)
  const totaalBetaald = facturen
    .filter((f: any) => f.status === 'betaald')
    .reduce((s: number, f: any) => s + totaalFactuur(f), 0)

  // Zakelijke klant: begroet de contactpersoon, niet de bedrijfsnaam
  const voornaam = ((klant.type === 'Zakelijk' && klant.contactpersoon) || klant.naam || '').split(' ')[0] || 'klant'

  // 50/50: voorschot- en eindfactuur horen bij elkaar en staan samen in één kaart, elk met een eigen Tikkie.
  // De query hierboven filtert op de klant van deze sessie: alleen díe klant krijgt de Tikkie-links.
  // Bedrag van een termijn aangepast (meer-/minderwerk): dan is het geen precieze 50% meer
  const heeftCorrectie = (f: any) => Array.isArray(f?.regels) && f.regels.some(isCorrectieRegel)
  const pctVan = (f: any) => {
    const andere = (facturen as any[]).find(x => x.id === f.gekoppelde_factuur_id)
    return heeftCorrectie(f) || heeftCorrectie(andere) ? '' : ' (50%)'
  }
  const termijnNaam = (f: any) => f.soort === 'voorschot' ? `Eerste termijn${pctVan(f)}` : f.soort === 'eind' ? `Tweede termijn${pctVan(f)}` : null
  const eindVan = new Map<number, any>()
  for (const f of facturen as any[]) {
    if (f.soort !== 'voorschot') continue
    const eind = (facturen as any[]).find(e => e.soort === 'eind' && e.id === f.gekoppelde_factuur_id)
    if (eind) eindVan.set(f.id, eind)
  }
  const inPaar = new Set<number>(Array.from(eindVan.values()).map(e => e.id))
  const tikkieUrls = new Map<number, string | null>()
  await Promise.all(Array.from(eindVan.entries()).flatMap(([vId, eind]) => {
    const v = (facturen as any[]).find(f => f.id === vId)
    return [v, eind].filter(f => f.status !== 'betaald' && totaalFactuur(f) > 0).map(async f => {
      tikkieUrls.set(f.id, (await betaalLinkVoorFactuur(f).catch(() => null))?.url ?? null)
    })
  }))

  // Openstaande acties voor de klant, bovenaan het portaal
  type Taak = { href: string; soort: 'pay' | 'sign'; titel: string; meta: string; cta: string }
  const teDoen: Taak[] = [
    ...facturen.filter((f: any) => f.status !== 'betaald' && totaalFactuur(f) > 0).map((f: any): Taak => ({
      href: `/klant/factuur/${f.id}`, soort: 'pay', titel: termijnNaam(f) ? `${termijnNaam(f)} betalen · factuur ${f.factuurnummer}` : `Factuur ${f.factuurnummer} betalen`,
      meta: `${formatEuro(totaalFactuur(f))}${f.status === 'te_laat' ? ' · vervaldatum verstreken' : ''}`, cta: 'Betalen',
    })),
    ...offertes.filter((o: any) => o.status === 'gestuurd').map((o: any): Taak => ({
      href: `/klant/offerte/${o.id}`, soort: 'sign', titel: `Offerte OZVT-${String(o.offertenummer).padStart(4, '0')} bekijken`,
      meta: `${formatEuro(totaalOfferte(o))} · wacht op uw akkoord`, cta: 'Bekijken',
    })),
    ...rapporten.filter((r: any) => !r.getekend_op).map((r: any): Taak => ({
      href: `/klant/rapport/${r.id}`, soort: 'sign', titel: `${r.titel} ondertekenen`,
      meta: 'Opleveringsrapport', cta: 'Tekenen',
    })),
  ]

  return (
    <div>
      <section className="kp-hero">
        <div className="kp-eyebrow">Klantportaal</div>
        <h1>Goedendag, {voornaam}. <span>Alles op één plek.</span></h1>
        <p>Uw projecten, offertes en facturen bij Ozvolt Elektrotechniek.</p>
        {(() => {
          const stats = [
            klussen.length > 0 && { k: klussen.length === 1 ? 'Project' : 'Projecten', v: String(klussen.length) },
            totaalOpen > 0
              ? { k: 'Openstaand', v: formatEuro(totaalOpen), href: '#facturen' }
              : facturen.length > 0 && { k: 'Facturen', v: 'Alles betaald' },
            totaalBetaald > 0 && { k: 'Voldaan', v: formatEuro(totaalBetaald) },
          ].filter(Boolean) as { k: string; v: string; href?: string }[]
          if (stats.length === 0) return <div style={{ height: 40 }} />
          return (
            <dl className="kp-hero-stats" style={{ ['--kp-n' as any]: stats.length }}>
              {stats.map(st => st.href ? (
                <a key={st.k} href={st.href} className="kp-hero-stat"><dt>{st.k}</dt><dd>{st.v}</dd></a>
              ) : (
                <div key={st.k} className="kp-hero-stat"><dt>{st.k}</dt><dd>{st.v}</dd></div>
              ))}
            </dl>
          )
        })()}
      </section>

      {/* ── Wat u nu kunt doen ── */}
      {teDoen.length > 0 && (
        <section className="kp-section">
          <div className="kp-section-head"><h2 className="kp-section-title">Voor u klaargezet</h2></div>
          <div className="kp-todo">
            {teDoen.map(t => (
              <Link key={t.href} href={t.href} className="kp-todo-item">
                <span className={`kp-todo-icon ${t.soort}`}><Icon name={t.soort === 'pay' ? 'payments' : 'edit'} size={20} strokeWidth={1.8} /></span>
                <span className="kp-todo-body">
                  <span className="kp-todo-title" style={{ display: 'block' }}>{t.titel}</span>
                  <span className="kp-todo-meta" style={{ display: 'block' }}>{t.meta}</span>
                </span>
                <span className="kp-todo-cta">{t.cta}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* ── Projecten ── */}
      <section className="kp-section">
        <div className="kp-section-head">
          <h2 className="kp-section-title">Uw projecten</h2>
        </div>
        {klussen.length === 0 ? (
          <div className="kp-empty">Op dit moment geen lopende projecten.</div>
        ) : klussen.map((k: any) => {
          const punten: any[] = (portaalPuntenMap[k.id] ?? []).filter((p: any) => p.omschrijving)
          return (
            <div key={k.id} className="kp-card">
              <div className="kp-card-row">
                <div style={{ minWidth: 0 }}>
                  <div className="kp-card-title">{k.type_werk || 'Project'}</div>
                  {k.omschrijving && <div className="kp-card-meta" style={{ whiteSpace: 'pre-wrap' }}>{k.omschrijving}</div>}
                </div>
                <div className="kp-card-side">
                  <span className={`kp-badge ${badgeKlasse(k.status)}`}>{statusLabel(k.status)}</span>
                </div>
              </div>
              {punten.length > 0 && (
                <div className="kp-bullets">
                  <div className="kp-bullets-head">Afgesproken werkzaamheden</div>
                  {punten.map((p: any, i: number) => (
                    <div key={i} className="kp-bullet">
                      <span className="kp-bullet-dot" />
                      <div>
                        <span className="kp-bullet-text">{p.omschrijving}</span>
                        {p.toelichting && (isMeerregelig(p.toelichting)
                          ? <div className="kp-bullet-toel"><ToelichtingTekst tekst={p.toelichting} /></div>
                          : <span className="kp-bullet-toel"> — {p.toelichting}</span>)}
                        {p.door === 'klant'      && <span className="kp-pill kp-pill-klant">Door u</span>}
                        {p.door === 'gezamenlijk'&& <span className="kp-pill kp-pill-samen">Gezamenlijk</span>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </section>

      {/* ── Offertes ── */}
      <section className="kp-section">
        <div className="kp-section-head">
          <h2 className="kp-section-title">Offertes</h2>
        </div>
        {offertes.length === 0 ? (
          <div className="kp-empty">Nog geen offertes.</div>
        ) : offertes.map((o: any) => (
          <Link key={o.id} href={`/klant/offerte/${o.id}`} className="kp-card-link">
            <div className="kp-card">
              <div className="kp-card-row">
                <div>
                  <div className="kp-card-title">Offerte OZVT-{String(o.offertenummer).padStart(4,'0')}</div>
                  <div className="kp-card-meta">{new Date(o.datum).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
                </div>
                <div className="kp-card-side">
                  <div className="kp-card-amount">{formatEuro(totaalOfferte(o))}</div>
                  <span className={`kp-badge ${badgeKlasse(o.status)}`}>{statusLabel(o.status)}</span>
                </div>
              </div>
            </div>
          </Link>
        ))}
      </section>

      {/* ── Werkafspraken ── */}
      {werkafspraken.length > 0 && (
        <section className="kp-section">
          <div className="kp-section-head">
            <h2 className="kp-section-title">Werkafspraken</h2>
          </div>
          {werkafspraken.map((w: any) => {
            const afspraken: { omschrijving: string; toelichting?: string; door?: string }[] = Array.isArray(w.afspraken) ? w.afspraken : []
            return (
              <div key={w.id} className="kp-card">
                <div className="kp-card-row">
                  <div>
                    <div className="kp-card-title">
                      {w.titel || `Werkafspraken OZWA-${String(w.afspraaknummer).padStart(4,'0')}`}
                    </div>
                    <div className="kp-card-meta">{new Date(w.datum).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
                  </div>
                  <div className="kp-card-side">
                    <span className={`kp-badge ${w.status === 'geaccepteerd' ? 'kp-badge-green' : 'kp-badge-amber'}`}>{statusLabel(w.status)}</span>
                  </div>
                </div>
                {afspraken.length > 0 && (
                  <div className="kp-bullets">
                    {afspraken.map((a, i) => (
                      <div key={i} className="kp-bullet">
                        <span className="kp-bullet-dot" />
                        <div>
                          <span className="kp-bullet-text">{a.omschrijving}</span>
                          {a.toelichting && (isMeerregelig(a.toelichting)
                          ? <div className="kp-bullet-toel"><ToelichtingTekst tekst={a.toelichting} /></div>
                          : <span className="kp-bullet-toel"> — {a.toelichting}</span>)}
                          {a.door === 'klant'      && <span className="kp-pill kp-pill-klant">Door u</span>}
                          {a.door === 'gezamenlijk'&& <span className="kp-pill kp-pill-samen">Gezamenlijk</span>}
                          {a.door === 'ozvolt'     && <span className="kp-pill kp-pill-ozvolt">Door Ozvolt</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </section>
      )}

      {/* ── Facturen ── */}
      <section className="kp-section" id="facturen">
        <div className="kp-section-head">
          <h2 className="kp-section-title">Facturen</h2>
        </div>
        {facturen.length === 0 ? (
          <div className="kp-empty">Nog geen facturen.</div>
        ) : facturen.map((f: any) => {
          const isBetaald = f.status === 'betaald'
          const bedrag = totaalFactuur(f)
          // Tweede termijn staat al in de kaart van de eerste
          if (inPaar.has(f.id)) return null
          const eind = eindVan.get(f.id)
          if (eind) return (
            <div key={f.id} className="kp-card">
              <div className="kp-card-title">Betaling in twee termijnen</div>
              <div className="kp-card-meta" style={{ marginBottom: 4 }}>U kunt beide termijnen nu al betalen, elk met een eigen betaallink.</div>
              {[f, eind].map((t: any, i: number) => {
                const betaald = t.status === 'betaald'
                const url = tikkieUrls.get(t.id) ?? `/klant/factuur/${t.id}`
                return (
                  <div key={t.id} className="kp-card-row" style={{ alignItems: 'center', paddingTop: 12, marginTop: 12, borderTop: '1px solid var(--kp-line)' }}>
                    <div>
                      <div style={{ fontWeight: 700 }}>{i === 0 ? `Eerste termijn${pctVan(f)}` : `Tweede termijn${pctVan(f)}`}</div>
                      <div className="kp-card-meta">
                        <Link href={`/klant/factuur/${t.id}`} style={{ color: 'inherit' }}>Factuur {t.factuurnummer}</Link>
                        {' · '}{i === 0 ? 'bij start' : 'na oplevering'}
                      </div>
                    </div>
                    <div className="kp-card-side">
                      <div className="kp-card-amount">{formatEuro(totaalFactuur(t))}</div>
                      {betaald
                        ? <span className="kp-badge kp-badge-green">Betaald</span>
                        : <a href={url} className="kp-btn kp-btn-primary" style={{ padding: "9px 20px" }}>Betalen</a>}
                    </div>
                  </div>
                )
              })}
            </div>
          )
          return (
            <Link key={f.id} href={`/klant/factuur/${f.id}`} className="kp-card-link">
              <div className="kp-card">
                <div className="kp-card-row">
                  <div>
                    <div className="kp-card-title">Factuur {f.factuurnummer}</div>
                    <div className="kp-card-meta">{new Date(f.factuurdatum).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
                    <span className="kp-btn-link" style={{ marginTop: 6 }}>{isBetaald ? 'Bekijken / downloaden →' : 'Bekijken en betalen →'}</span>
                  </div>
                  <div className="kp-card-side">
                    <div className="kp-card-amount">{formatEuro(bedrag)}</div>
                    <span className={`kp-badge ${isBetaald ? 'kp-badge-green' : (f.status === 'te_laat' ? 'kp-badge-red' : 'kp-badge-amber')}`}>
                      {f.soort === 'credit' ? 'Creditnota' : isBetaald ? 'Betaald' : (f.status === 'te_laat' ? 'Te laat' : 'Openstaand')}
                    </span>
                  </div>
                </div>
              </div>
            </Link>
          )
        })}
      </section>

      {/* ── Opleveringsrapporten ── */}
      {rapporten.length > 0 && (
        <section className="kp-section">
          <div className="kp-section-head">
            <h2 className="kp-section-title">Opleveringsrapporten</h2>
          </div>
          {rapporten.map((r: any) => (
            <Link key={r.id} href={`/klant/rapport/${r.id}`} className="kp-card-link">
              <div className="kp-card">
                <div className="kp-card-row">
                  <div>
                    <div className="kp-card-title">{r.titel}</div>
                    <div className="kp-card-meta">{new Date(r.aangemaakt_op).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
                  </div>
                  <div className="kp-card-side">
                    <span className={`kp-badge ${r.getekend_op ? 'kp-badge-green' : 'kp-badge-amber'}`}>
                      {r.getekend_op ? 'Ondertekend' : 'Nog te ondertekenen'}
                    </span>
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </section>
      )}

      {/* ── Documenten ── */}
      {documenten.length > 0 && (
        <section className="kp-section">
          <div className="kp-section-head">
            <h2 className="kp-section-title">Documenten</h2>
          </div>
          {documenten.map((d: any) => (
            <a key={d.id} href={d.url} target="_blank" rel="noopener noreferrer" className="kp-card-link">
              <div className="kp-card">
                <div className="kp-card-row">
                  <div>
                    <div className="kp-card-title">{d.naam}</div>
                    <div className="kp-card-meta">{new Date(d.aangemaakt_op).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
                  </div>
                  <div className="kp-card-side">
                    <span className="kp-badge kp-badge-blue">PDF</span>
                  </div>
                </div>
              </div>
            </a>
          ))}
        </section>
      )}

      {/* ── Profiel link ── */}
      <div style={{ marginTop: 40, textAlign: 'center' }}>
        <Link href="/klant/profiel" className="kp-btn-link">Mijn gegevens wijzigen</Link>
      </div>
    </div>
  )
}
