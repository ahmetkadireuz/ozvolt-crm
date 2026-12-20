'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { formatEuro, betaalplanTermijnen, betaalplanVergrendeld } from '@/lib/utils'
import Icon from '@/components/Icon'
import WhatsAppKnop from './WhatsAppKnop'
import PortaalOpenKnop from '@/components/PortaalOpenKnop'
import { waNummer } from '@/lib/whatsapp'

export default function OfferteActions({ offerte, offerteId, totalen, opgeslagenTotalen, nietOpgeslagen = false, liveBtw, liveKorting, acceptUrl, facturen, afspraken, idealAan = false, verzendFouten = [] }: {
  offerte: any; offerteId: number
  /** Live (zoals nu in de editor) */
  totalen: any
  /** Zoals opgeslagen (wat de klant ziet) */
  opgeslagenTotalen?: any
  nietOpgeslagen?: boolean
  liveBtw?: number
  liveKorting?: number
  acceptUrl: string | null; facturen: any[]; afspraken: any[]; idealAan?: boolean
  /** Mislukte verzendpogingen (nieuwste eerst), uit de verzendlog */
  verzendFouten?: { fout: string | null; op: string; ontvanger: string | null }[]
}) {
  const router = useRouter()
  const opgeslagen = opgeslagenTotalen ?? totalen
  const [bericht, setBericht] = useState<{ ok: boolean; tekst: string } | null>(null)
  const [bezigVersturen, setBezigVersturen] = useState(false)
  const [waGeopend, setWaGeopend] = useState(false)
  const [inclAfspraak, setInclAfspraak] = useState(false)
  const [maakAfspraakLoading, setMaakAfspraakLoading] = useState(false)

  async function updateStatus(status: string) {
    const res = await fetch(`/api/offertes/${offerteId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      alert('Status wijzigen mislukt: ' + (data?.error ?? `Serverfout ${res.status}`))
    }
    router.refresh()
  }

  async function versturen() {
    const afspraakId = afspraken[0]?.id ?? null
    const msg = inclAfspraak && afspraakId
      ? 'Offerte + werkafspraken per e-mail versturen naar de klant?'
      : 'Offerte per e-mail versturen naar de klant?'
    if (!confirm(nietOpgeslagen ? `${msg}\n\nLet op: je wijzigingen zijn nog niet opgeslagen; de klant krijgt de opgeslagen versie (${formatEuro(opgeslagen.inclBtw)}).` : msg)) return
    setBezigVersturen(true)
    setBericht(null)
    try {
      const res = await fetch(`/api/offertes/${offerteId}/versturen`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inclAfspraak: inclAfspraak && !!afspraakId, afspraakId }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.ok) setBericht({ ok: true, tekst: `Offerte gemaild naar ${data.naar}.` })
      else setBericht({ ok: false, tekst: `Versturen mislukt — de offerte is níet verstuurd en de status is niet gewijzigd. ${data.error ?? `Serverfout ${res.status}`}` })
    } catch (err: any) {
      setBericht({ ok: false, tekst: `Versturen mislukt (geen verbinding): ${err?.message ?? 'onbekende fout'}` })
    } finally {
      setBezigVersturen(false)
      router.refresh()
    }
  }

  /** Handmatig verstuurd (bv. via WhatsApp of zelf gemaild): status 'gestuurd' + Verstuurd-tijd */
  async function markeerVerstuurd(hoe: string) {
    const res = await fetch(`/api/offertes/${offerteId}/markeer-verstuurd`, { method: 'POST' })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) { setBericht({ ok: false, tekst: 'Markeren mislukt: ' + (data?.error ?? `Serverfout ${res.status}`) }); return }
    setWaGeopend(false)
    setBericht({ ok: true, tekst: `Gemarkeerd als verstuurd${hoe ? ` (${hoe})` : ''}.` })
    router.refresh()
  }

  const [linkGekopieerd, setLinkGekopieerd] = useState(false)

  async function kopieerLink() {
    if (!acceptUrl) return
    try {
      await navigator.clipboard.writeText(acceptUrl)
      setLinkGekopieerd(true)
      setTimeout(() => setLinkGekopieerd(false), 2000)
    } catch {
      alert('Kopiëren mislukt — houd de link ingedrukt en kies Kopieer.')
    }
  }

  async function maakAfspraak() {
    setMaakAfspraakLoading(true)
    const res = await fetch('/api/afspraken', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ klant_id: offerte.klant_id, offerte_id: offerteId, datum: new Date().toISOString().slice(0, 10), afspraken: [] }),
    })
    const data = await res.json()
    setMaakAfspraakLoading(false)
    if (data.id) { router.push(`/afspraken/${data.id}`); router.refresh() }
    else alert('Aanmaken mislukt')
  }

  const [factuurBezig, setFactuurBezig] = useState(false)
  const geaccepteerd = offerte.status === 'geaccepteerd' || !!offerte.accepted_at
  // Ook vóór akkoord factureren (bv. mondeling akkoord, of de offerte is intussen verlopen)
  const kanFactureren = geaccepteerd || ['gestuurd', 'verlopen'].includes(offerte.status)

  async function maakFactuur() {
    if (!geaccepteerd && !confirm('Offerte is nog niet geaccepteerd. Toch factureren?')) return
    setFactuurBezig(true)
    const res = await fetch(`/api/offertes/${offerteId}/factuur`, { method: 'POST' })
    const data = await res.json()
    if (data.factuurId) { router.push(`/facturen/${data.factuurId}`); return }
    setFactuurBezig(false)
    alert(data.error ? `Aanmaken mislukt: ${data.error}` : 'Aanmaken mislukt')
  }

  const [betaallinkLoading, setBetaallinkLoading] = useState(false)

  // Betaalplan (los van Moneybird): te wijzigen tot er een factuur bij de offerte verstuurd is
  const is5050 = !!offerte.betaling_50_50
  const planVast = betaalplanVergrendeld(offerte, facturen)
  const [termijn1, termijn2] = betaalplanTermijnen(opgeslagen.inclBtw)
  const [planBezig, setPlanBezig] = useState(false)

  async function kiesBetaalplan(split: boolean) {
    if (split === is5050 || planVast) return
    setPlanBezig(true)
    const res = await fetch(`/api/offertes/${offerteId}/betaalplan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ betaling_50_50: split }),
    })
    const data = await res.json().catch(() => ({}))
    setPlanBezig(false)
    if (!res.ok) alert('Betaalplan wijzigen mislukt: ' + (data?.error ?? `Serverfout ${res.status}`))
    router.refresh()
  }

  async function maakBetaallinks(split: boolean) {
    const vraag = split
      ? 'Voorschotfactuur (50%) aanmaken en in Moneybird zetten? De eindfactuur (restant) wordt meteen ook zichtbaar voor de klant, maar gaat pas naar Moneybird als je hem daar zelf verwerkt.'
      : 'Factuur (100%) aanmaken en in Moneybird zetten met een online betaallink?'
    if (!confirm(vraag)) return
    setBetaallinkLoading(true)
    try {
      const res = await fetch(`/api/offertes/${offerteId}/betaallinks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ betaling_50_50: split }),
      })
      const text = await res.text()
      const data = text ? JSON.parse(text) : {}
      if (data.ok) { alert('Betaallink aangemaakt!'); router.refresh() }
      else alert('Fout: ' + (data.error || `Server error ${res.status}`))
    } catch (err: any) {
      alert('Fout: ' + (err?.message ?? 'Onbekend'))
    } finally {
      setBetaallinkLoading(false)
    }
  }

  async function deleteOfferte() {
    if (!confirm('Offerte verwijderen?')) return
    await fetch(`/api/offertes/${offerteId}`, { method: 'DELETE' })
    router.push('/offertes')
  }

  const STATUSES = ['concept','gestuurd','geaccepteerd','verlopen','geweigerd']
  const STATUS_LABELS: Record<string, string> = {
    concept: 'Concept', gestuurd: 'Gestuurd', geaccepteerd: 'Geaccepteerd', verlopen: 'Verlopen', geweigerd: 'Geweigerd',
  }
  const [statusNotitie, setStatusNotitie] = useState(offerte.status_notitie ?? '')

  async function saveStatusNotitie() {
    await fetch(`/api/offertes/${offerteId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: offerte.status, status_notitie: statusNotitie }),
    })
    router.refresh()
  }

  // Alleen tonen als de laatste mislukte poging nieuwer is dan de laatste gelukte verzending
  const laatsteFout = verzendFouten.find(f => !offerte.sent_at || new Date(f.op) > new Date(offerte.sent_at)) ?? null
  const dt = (v: string) => new Date(v).toLocaleString('nl-NL', { dateStyle: 'medium', timeStyle: 'short' })
  const werkafspraakNr = (a: any) => `OZWA-${String(a.afspraaknummer).padStart(4, '0')}`
  const soortNaam = (f: any) => f.soort === 'voorschot' ? 'Voorschotfactuur' : f.soort === 'eind' ? 'Eindfactuur' : 'Factuur'

  return (
    <div className="doc-zij">
      {/* Overzicht: bedrag, status, tijdlijn */}
      <section className="zk zk-overzicht" aria-label="Overzicht">
        <div className="zk-label">Totaal incl. {Number(liveBtw ?? offerte.btw_pct)}% btw</div>
        <div className="zk-bedrag">{formatEuro(totalen.inclBtw)}</div>
        {totalen.korting > 0 && (
          <div style={{ fontSize: '.8rem', color: 'var(--text-soft)', marginTop: 4 }}>incl. {formatEuro(Number(liveKorting ?? totalen.korting))} korting</div>
        )}
        {nietOpgeslagen && (
          <div style={{ fontSize: '.76rem', color: 'var(--tint-amber, #b45309)', marginTop: 4 }}>
            Nog niet opgeslagen — opgeslagen: {formatEuro(opgeslagen.inclBtw)}
          </div>
        )}

        <hr className="zk-scheiding" />
        <div className="zk-label" style={{ marginBottom: 6 }}>Status</div>
        {offerte.status === 'vervangen' ? (
          <div style={{ fontSize: '.84rem', color: 'var(--text-2)' }}>
            Vervangen door een nieuwere versie. De klant kan deze offerte niet meer tekenen.
          </div>
        ) : (
          <div className="seg" role="group" aria-label="Status" style={{ ['--kol' as string]: 3 }}>
            {STATUSES.map(s => (
              <button key={s} type="button" className="seg-knop" onClick={() => updateStatus(s)}
                disabled={offerte.status === s} aria-pressed={offerte.status === s} title={STATUS_LABELS[s]}>
                {s === 'geaccepteerd' ? 'Akkoord' : STATUS_LABELS[s]}
              </button>
            ))}
          </div>
        )}

        {(offerte.sent_at || offerte.geopend_op || offerte.accepted_at || laatsteFout) && (
          <div style={{ marginTop: 10 }}>
            {laatsteFout && (
              <div className="zk-regel" title={laatsteFout.fout ?? undefined}>
                <span style={{ color: 'var(--red)' }}>Versturen mislukt</span>
                <span style={{ color: 'var(--red)' }}>{dt(laatsteFout.op)}</span>
              </div>
            )}
            {laatsteFout?.fout && (
              <div style={{ fontSize: '.72rem', color: 'var(--text-soft)', margin: '-2px 0 6px', lineHeight: 1.35, wordBreak: 'break-word' }}>
                {laatsteFout.ontvanger ? `Naar ${laatsteFout.ontvanger}: ` : ''}{laatsteFout.fout}
              </div>
            )}
            {offerte.sent_at && <div className="zk-regel"><span>Verstuurd</span><span>{dt(offerte.sent_at)}</span></div>}
            {offerte.geopend_op && <div className="zk-regel"><span>Geopend door klant</span><span>{dt(offerte.geopend_op)}</span></div>}
            {offerte.accepted_at && (
              <div className="zk-regel"><span>Akkoord</span><span style={{ color: 'var(--green)' }}>{offerte.accepted_name ?? 'klant'} · {dt(offerte.accepted_at)}</span></div>
            )}
          </div>
        )}

        <hr className="zk-scheiding" />
        {!offerte.klant_email && <div className="zk-uitleg" style={{ marginTop: 0, marginBottom: 8, color: 'var(--red)' }}>De klant heeft geen e-mailadres.</div>}
        {afspraken.length > 0 && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '.8rem', color: 'var(--text-2)', marginBottom: 8, cursor: 'pointer' }}>
            <input type="checkbox" checked={inclAfspraak} onChange={e => setInclAfspraak(e.target.checked)} style={{ width: 15, height: 15 }} />
            Werkafspraken meesturen ({werkafspraakNr(afspraken[0])})
          </label>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: acceptUrl ? '1fr 1fr' : '1fr', gap: 6 }}>
          <button type="button" className="btn btn-primary btn-sm" style={{ justifyContent: 'center' }} onClick={versturen} disabled={!offerte.klant_email || bezigVersturen}>
            <Icon name="send" size={15} />
            {bezigVersturen ? 'Versturen…' : offerte.sent_at ? 'Opnieuw mailen' : 'Mailen'}
          </button>
          {acceptUrl && (
            <WhatsAppKnop
              telefoon={offerte.klant_tel}
              klantNaam={offerte.klant_naam}
              offerteNr={`OZVT-${String(offerte.offertenummer).padStart(4,'0')}`}
              totaal={formatEuro(opgeslagen.inclBtw)}
              url={acceptUrl}
              label="WhatsApp"
              className="btn btn-success btn-sm"
              style={{ justifyContent: 'center' }}
              onGeopend={() => setWaGeopend(true)}
            />
          )}
        </div>
        {bericht && (
          <div role="status" style={{ marginTop: 8, fontSize: '.8rem', lineHeight: 1.4, padding: '7px 10px', borderRadius: 8, wordBreak: 'break-word',
            background: bericht.ok ? 'var(--tint-green-bg, #dcfce7)' : 'var(--tint-red-bg, #fee2e2)', color: bericht.ok ? 'var(--tint-green, #166534)' : 'var(--tint-red, #991b1b)' }}>
            {bericht.tekst}
          </div>
        )}
        {waGeopend && !['geaccepteerd', 'vervangen'].includes(offerte.status) && (
          <div style={{ marginTop: 8, fontSize: '.8rem', color: 'var(--text-2)' }}>
            WhatsApp-bericht verstuurd?{' '}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => markeerVerstuurd('WhatsApp')}>Markeer als verstuurd</button>
          </div>
        )}
        {offerte.status === 'concept' && !waGeopend && (
          <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 6, width: '100%', justifyContent: 'center' }}
            onClick={() => { if (confirm('Offerte markeren als verstuurd? De klant ziet hem dan ook in het klantportaal.')) markeerVerstuurd('') }}>
            Markeer als verstuurd
          </button>
        )}
        <details className="mini-meer" open={!!offerte.status_notitie} style={{ marginTop: 10 }}>
          <summary>{offerte.status_notitie ? 'Situatie / notitie' : '+ situatie / notitie'}</summary>
          <textarea
            value={statusNotitie}
            onChange={e => setStatusNotitie(e.target.value)}
            placeholder="bijv. Wachten op akkoord woningcorporatie…"
            className="form-ctrl"
            rows={2}
            aria-label="Situatie / notitie (intern)"
            style={{ width: '100%', resize: 'vertical', fontSize: '.82rem' }}
          />
          {statusNotitie !== (offerte.status_notitie ?? '') && (
            <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 6, width: '100%', justifyContent: 'center' }} onClick={saveStatusNotitie}>
              Notitie opslaan
            </button>
          )}
        </details>
      </section>

      {/* Link en klantportaal: inklapbaar */}
      <details className="zk zk-meer">
        <summary>Link &amp; klantportaal</summary>
        {acceptUrl && (
          <div className="zk-rij">
            <input className="form-ctrl" value={acceptUrl} readOnly onFocus={e => e.target.select()} aria-label="Link voor de klant" />
            <button type="button" className="btn btn-ghost btn-sm" title="Kopiëren" aria-label="Link kopiëren" onClick={kopieerLink}>
              <Icon name={linkGekopieerd ? 'check' : 'copy'} size={16} />
            </button>
          </div>
        )}
        {acceptUrl && !waNummer(offerte.klant_tel) && (
          <div className="zk-uitleg">Geen (geldig) mobiel nummer bij de klant — bij WhatsApp kies je het contact zelf.</div>
        )}
        <PortaalOpenKnop
          klantId={offerte.klant_id}
          naar={offerte.status === 'concept' ? undefined : `/klant/offerte/${offerteId}`}
          style={{ width: '100%', justifyContent: 'center', marginTop: 8 }}
        />
        {offerte.status === 'concept' && (
          <div className="zk-uitleg">Concept: de offerte staat pas in het klantportaal als hij verstuurd is (mailen, WhatsApp of “Markeer als verstuurd”).</div>
        )}
      </details>

      {/* Betaalplan en facturen */}
      <section className="zk" aria-label="Factuur en betaling">
        <h2 className="zk-kop">Factuur &amp; betaling</h2>
        <div className="zk-label" style={{ marginBottom: 6 }}>Betaalplan</div>
        <div className="seg" role="group" aria-label="Betaalplan">
          {[{ split: false, label: 'In één keer' }, { split: true, label: '50 / 50' }].map(k => (
            <button key={k.label} type="button" className="seg-knop" onClick={() => kiesBetaalplan(k.split)}
              disabled={planBezig || is5050 === k.split || !!planVast} aria-pressed={is5050 === k.split}>
              {k.label}
            </button>
          ))}
        </div>
        {is5050 && totalen.inclBtw > 0 && (
          <div style={{ marginTop: 8 }}>
            <div className="zk-regel"><span>Bij start (50%)</span><span>{formatEuro(termijn1)}</span></div>
            <div className="zk-regel"><span>Na oplevering (50%)</span><span>{formatEuro(termijn2)}</span></div>
          </div>
        )}
        <div className="zk-uitleg">
          {planVast
            ? `Het betaalplan ligt vast: ${planVast}.`
            : facturen.length > 0
            ? 'Let op: een bestaande conceptfactuur verandert niet mee; splits hem op de factuur of draai de splitsing daar terug.'
            : is5050 ? '"Facturen aanmaken" maakt direct een voorschot- en een eindfactuur.' : 'De klant ziet het betaalplan op de offerte en de PDF.'}
        </div>

        <hr className="zk-scheiding" />
        {facturen.length > 0 ? (
          <div>
            {facturen.map((f: any) => (
              <Link key={f.id} href={`/facturen/${f.id}`} className="zk-link">
                <strong>{soortNaam(f)} {f.factuurnummer}</strong>
                <span className={`vd-chip ${f.status === 'betaald' ? 'chip-groen' : f.status === 'concept' ? 'chip-amber' : 'chip-blauw'}`}>{f.status}</span>
              </Link>
            ))}
          </div>
        ) : kanFactureren ? (
          <div className="zk-knoppen">
            <button type="button" className="btn btn-success" onClick={maakFactuur} disabled={factuurBezig}>
              <Icon name="receipt" size={16} />
              {factuurBezig ? 'Aanmaken…' : is5050 ? 'Facturen aanmaken (voorschot + eind)' : 'Factuur aanmaken'}
            </button>
          </div>
        ) : (
          <div style={{ fontSize: '.82rem', color: 'var(--text-soft)' }}>Nog geen factuur. Factureren kan zodra de offerte verstuurd is.</div>
        )}

        {/* Online betaallinks via Moneybird: alleen als BETAAL_IDEAL=aan */}
        {idealAan && (
          <>
            <hr className="zk-scheiding" />
            <div className="zk-label" style={{ marginBottom: 6 }}>Online betaling (Moneybird)</div>
            {offerte.betaal_url ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div className="zk-rij">
                  <input className="form-ctrl" value={offerte.betaal_url} readOnly aria-label="Betaallink termijn 1" />
                  <button type="button" className="btn btn-ghost btn-sm" title="Kopiëren" onClick={() => navigator.clipboard.writeText(offerte.betaal_url)}>
                    <Icon name="copy" size={16} />
                  </button>
                </div>
                {offerte.betaling_50_50 && offerte.betaal_url_2 && (
                  <div className="zk-rij">
                    <input className="form-ctrl" value={offerte.betaal_url_2} readOnly aria-label="Betaallink termijn 2" />
                    <button type="button" className="btn btn-ghost btn-sm" title="Kopiëren" onClick={() => navigator.clipboard.writeText(offerte.betaal_url_2)}>
                      <Icon name="copy" size={16} />
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="zk-knoppen">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => maakBetaallinks(false)} disabled={betaallinkLoading}>
                  <Icon name="payments" size={16} />
                  {betaallinkLoading ? 'Bezig…' : 'Betaallink — volledig bedrag'}
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => maakBetaallinks(true)} disabled={betaallinkLoading}>
                  <Icon name="payments" size={16} />
                  {betaallinkLoading ? 'Bezig…' : 'Betaallink — 50% voorschot'}
                </button>
              </div>
            )}
            <div className="zk-uitleg">Maakt de factuur aan en zet hem in Moneybird; de klant betaalt via iDEAL of overschrijving.</div>
          </>
        )}
      </section>

      {/* Werkafspraken */}
      <section className="zk" aria-label="Werkafspraken">
        <div className="zk-kop" style={{ marginBottom: afspraken.length ? 4 : 0 }}>
          <span>Werkafspraken</span>
          <button type="button" className="vd-meer" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, font: 'inherit', fontSize: '.8rem', fontWeight: 600 }}
            onClick={maakAfspraak} disabled={maakAfspraakLoading}>
            {maakAfspraakLoading ? 'Aanmaken…' : '+ nieuw'}
          </button>
        </div>
        {afspraken.map((a: any) => (
          <Link key={a.id} href={`/afspraken/${a.id}`} className="zk-link">
            <strong>{werkafspraakNr(a)}</strong>
            <span style={{ fontSize: '.74rem', color: 'var(--text-soft)' }}>
              {a.sent_at ? `verstuurd ${new Date(a.sent_at).toLocaleDateString('nl-NL')}` : 'niet verstuurd'}
            </span>
          </Link>
        ))}
      </section>

      <details className="zk zk-meer">
        <summary>Meer opties</summary>
        <button type="button" className="btn btn-danger-outline btn-sm" onClick={deleteOfferte} style={{ width: '100%', justifyContent: 'center' }}>
          <Icon name="trash" size={16} />
          Offerte verwijderen
        </button>
      </details>
    </div>
  )
}
