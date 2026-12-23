'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { formatEuro, betaalplanTermijnen, betaalplanVergrendeld, type RegelItem } from '@/lib/utils'
import { margeOverRegels } from '@/lib/producten-shared'
import Icon from '@/components/Icon'
import WhatsAppKnop from './WhatsAppKnop'
import PortaalOpenKnop from '@/components/PortaalOpenKnop'
import { Knop, knopKlasse, Melding, SegmentKeuze, StatusLabel, Veld, Invoer, Tekstvak } from '@/components/ui'
import { waNummer } from '@/lib/whatsapp'
import { formatDatum, formatDatumTijdKort, vandaagSleutel } from '@/lib/tijd'
import { OFFERTE_FORM_ID, type OpslaanStatus } from './OfferteForm'
import s from './editor.module.css'

export default function OfferteActions({
  offerte, offerteId, eigenaar = false, totalen, opgeslagenTotalen, nietOpgeslagen = false, liveBtw, liveKorting,
  liveRegels, zonderPrijs = 0, opslaan, acceptUrl, facturen, afspraken, idealAan = false, verzendFouten = [],
}: {
  offerte: any; offerteId: number
  eigenaar?: boolean
  /** Live (zoals nu in de editor) */
  totalen: any
  /** Zoals opgeslagen (wat de klant ziet) */
  opgeslagenTotalen?: any
  nietOpgeslagen?: boolean
  liveBtw?: number
  liveKorting?: number
  /** Regels zoals nu in de editor (voor de marge) */
  liveRegels?: RegelItem[]
  /** Aantal regels zonder prijs: zolang > 0 kan er niet verstuurd worden */
  zonderPrijs?: number
  /** Status van het formulier (opslaan bezig, laatst opgeslagen, fout in een bedrag) */
  opslaan?: OpslaanStatus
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
      body: JSON.stringify({ klant_id: offerte.klant_id, offerte_id: offerteId, datum: vandaagSleutel(), afspraken: [] }),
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

  // Verwijderen alleen bij een concept dat nooit verstuurd is (verstuurde offertes horen in het dossier)
  const magVerwijderen = offerte.status === 'concept' && !offerte.sent_at

  async function deleteOfferte() {
    if (!magVerwijderen) return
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
  const dt = (v: string) => formatDatumTijdKort(v)
  const werkafspraakNr = (a: any) => `OZWA-${String(a.afspraaknummer).padStart(4, '0')}`
  const soortNaam = (f: any) => f.soort === 'voorschot' ? 'Voorschotfactuur' : f.soort === 'eind' ? 'Eindfactuur' : 'Factuur'
  const factuurStatus = (st: string) => st === 'concept' ? 'concept' : st === 'betaald' ? 'betaald' : st === 'te_laat' ? 'te_laat' : 'verstuurd'

  // ── Versturen: wanneer niet, en waarom ──
  const prijzenTekst = `Nog ${zonderPrijs} ${zonderPrijs === 1 ? 'prijs' : 'prijzen'} invullen`
  const versturenUit: string | null =
    offerte.status === 'vervangen' ? 'Deze offerte is vervangen; verstuur de nieuwe versie'
    : !offerte.klant_email ? 'De klant heeft geen e-mailadres'
    : zonderPrijs > 0 ? prijzenTekst
    : null
  const versturenLabel = offerte.sent_at ? 'Opnieuw versturen' : 'Versturen'
  const opslaanUit = opslaan?.fout ? `Niet op te slaan: ${opslaan.fout}` : null

  // Marge (alleen eigenaar): productregels met inkoopprijs, live
  const marge = eigenaar ? margeOverRegels(liveRegels ?? offerte.regels ?? []) : null
  const btwPct = Number(liveBtw ?? offerte.btw_pct)

  const versturenKnop = (extra?: string) => (
    <Knop soort="primair" onClick={versturen} bezig={bezigVersturen} bezigTekst="Versturen…"
      disabled={!!versturenUit} uitReden={versturenUit} redenAlleenTitel
      aria-describedby={versturenUit ? 'versturen-reden' : undefined} className={extra}
      icoon={<Icon name="send" size={16} />}>
      {versturenLabel}
    </Knop>
  )
  const voorbeeldKnop = (
    <Knop soort="secundair" type="submit" form={OFFERTE_FORM_ID} name="actie" value="voorbeeld"
      disabled={opslaan?.bezig || !!opslaan?.fout} uitReden={opslaanUit} redenAlleenTitel
      title="Opslaan en de PDF openen zoals de klant hem krijgt" icoon={<Icon name="eye" size={16} />}>
      Voorbeeld
    </Knop>
  )

  return (
    <aside className={s.zij} aria-label="Samenvatting en versturen">
      {/* ── Totalen + marge ── */}
      <section className={s.kaart} data-paneel="betaling" aria-labelledby="kop-totalen">
        <h2 id="kop-totalen" className={s.srOnly}>Totalen</h2>
        <div className={s.regel}><span>Subtotaal</span><span>{formatEuro(totalen.subtotaal)}</span></div>
        {totalen.korting > 0 && (
          <div className={s.regel}><span>Korting</span><span>− {formatEuro(Number(liveKorting ?? totalen.korting))}</span></div>
        )}
        <div className={s.regel}><span>Btw {btwPct}%</span><span>{formatEuro(totalen.btw)}</span></div>
        <div className={s.totaalRegel}>
          <span>Totaal incl. btw</span>
          <span className={s.totaalBedrag}>{formatEuro(totalen.inclBtw)}</span>
        </div>
        {nietOpgeslagen && (
          <div className={s.nietOpgeslagen}>Nog niet opgeslagen — opgeslagen: {formatEuro(opgeslagen.inclBtw)}</div>
        )}
        {marge && (marge.aantalRegels > 0 ? (
          <div className={`${s.marge} ${marge.marge < 0 ? s.margeMin : ''}`}>
            <div className={s.margeRij}>
              <span>Marge</span>
              <span>{formatEuro(marge.marge)}{marge.margePct !== null && ` · ${String(marge.margePct).replace('.', ',')}%`}</span>
            </div>
            <div className={s.margeUitleg}>
              alleen jij ziet dit · productregels, ex btw
              {marge.zonderInkoop > 0 && ` · ${marge.zonderInkoop} zonder inkoopprijs telt niet mee`}
            </div>
          </div>
        ) : (
          <p className={s.margeLeeg}>Marge: nog geen productregels met inkoopprijs (alleen jij ziet dit).</p>
        ))}
      </section>

      {/* ── Betaalplan + datums ── */}
      <section className={`${s.kaart} ${s.stapel}`} data-paneel="betaling" aria-label="Betaalplan en geldigheid">
        <SegmentKeuze
          label="Betaalplan"
          name="betaalplan-keuze"
          waarde={is5050 ? '50_50' : 'volledig'}
          onKies={w => kiesBetaalplan(w === '50_50')}
          disabled={planBezig || !!planVast}
          opties={[{ waarde: 'volledig', label: 'In één keer' }, { waarde: '50_50', label: '50/50' }]}
        />
        {is5050 && totalen.inclBtw > 0 ? (
          <div className={s.termijnen}>
            <div className={s.regel}><span>50% bij start</span><span>{formatEuro(termijn1)}</span></div>
            <div className={s.regel}><span>50% na oplevering</span><span>{formatEuro(termijn2)}</span></div>
          </div>
        ) : null}
        <p className={s.klein}>
          {planVast
            ? `Het betaalplan ligt vast: ${planVast}.`
            : facturen.length > 0
            ? 'Let op: een bestaande conceptfactuur verandert niet mee; splits hem op de factuur of draai de splitsing daar terug.'
            : is5050 ? '"Facturen aanmaken" maakt direct een voorschot- en een eindfactuur.' : 'De klant ziet het betaalplan op de offerte en de PDF.'}
        </p>
        <div className={s.datums}>
          <Veld label="Datum">
            <Invoer type="date" name="datum" form={OFFERTE_FORM_ID} defaultValue={offerte.datum?.slice(0, 10)} />
          </Veld>
          <Veld label="Geldig tot">
            <Invoer type="date" name="geldig_tot" form={OFFERTE_FORM_ID} defaultValue={offerte.geldig_tot?.slice(0, 10)} />
          </Veld>
        </div>
      </section>

      {/* ── Versturen ── */}
      <section className={`${s.kaart} ${s.stapel}`} data-paneel="betaling" aria-labelledby="kop-versturen">
        <h2 id="kop-versturen" className={s.srOnly}>Versturen</h2>
        {versturenUit && (
          <div id="versturen-reden">
            <Melding soort={zonderPrijs > 0 ? 'waarschuwing' : 'fout'}>
              {zonderPrijs > 0 && versturenUit === prijzenTekst ? `${prijzenTekst} voordat je kunt versturen.` : `${versturenUit}.`}
            </Melding>
          </div>
        )}
        {afspraken.length > 0 && (
          <label className={s.vinkje}>
            <input type="checkbox" checked={inclAfspraak} onChange={e => setInclAfspraak(e.target.checked)} />
            Werkafspraken meesturen ({werkafspraakNr(afspraken[0])})
          </label>
        )}
        <Knop soort="rustig" type="submit" form={OFFERTE_FORM_ID} breed bezig={opslaan?.bezig} bezigTekst="Opslaan…"
          disabled={!!opslaan?.fout} uitReden={opslaanUit} icoon={<Icon name="check" size={16} />}>
          Opslaan
        </Knop>
        <div className={s.knoppenRij}>
          {voorbeeldKnop}
          {versturenKnop()}
        </div>
        <p className={s.statusUitleg}>
          {offerte.status === 'concept' ? 'Status blijft Concept tot de mail echt verstuurd is.' : 'De klant krijgt de opgeslagen versie.'}
          {opslaan?.om && <><br />Opgeslagen om {opslaan.om}.</>}
        </p>
        {bericht && <Melding soort={bericht.ok ? 'succes' : 'fout'} onSluit={() => setBericht(null)}>{bericht.tekst}</Melding>}
        {acceptUrl && (
          <WhatsAppKnop
            telefoon={offerte.klant_tel}
            klantNaam={offerte.klant_naam}
            offerteNr={`OZVT-${String(offerte.offertenummer).padStart(4,'0')}`}
            totaal={formatEuro(opgeslagen.inclBtw)}
            url={acceptUrl}
            label="Link via WhatsApp"
            className={knopKlasse('rustig', { breed: true })}
            onGeopend={() => setWaGeopend(true)}
          />
        )}
        {waGeopend && !['geaccepteerd', 'vervangen'].includes(offerte.status) && (
          <Melding soort="info">
            WhatsApp-bericht verstuurd?{' '}
            <Knop soort="tekst" onClick={() => markeerVerstuurd('WhatsApp')}>Markeer als verstuurd</Knop>
          </Melding>
        )}
        {offerte.status === 'concept' && !waGeopend && (
          <Knop soort="tekst" breed
            onClick={() => { if (confirm('Offerte markeren als verstuurd? De klant ziet hem dan ook in het klantportaal.')) markeerVerstuurd('') }}>
            Markeer als verstuurd
          </Knop>
        )}
      </section>

      {/* ── Status en verzendlog ── */}
      <section className={s.kaart} data-paneel="betaling" aria-labelledby="kop-status">
        <h2 id="kop-status" className={s.subKop}>Status</h2>
        {offerte.status === 'vervangen' ? (
          <p className={s.klein}>Vervangen door een nieuwere versie. De klant kan deze offerte niet meer tekenen.</p>
        ) : (
          <div className={s.statusKnoppen} role="group" aria-label="Status">
            {STATUSES.map(st => (
              <button key={st} type="button" className={s.statusKnop} onClick={() => updateStatus(st)}
                disabled={offerte.status === st} aria-pressed={offerte.status === st} title={STATUS_LABELS[st]}>
                {st === 'geaccepteerd' ? 'Akkoord' : STATUS_LABELS[st]}
              </button>
            ))}
          </div>
        )}

        {(offerte.sent_at || offerte.geopend_op || offerte.accepted_at || laatsteFout) && (
          <div className={s.tijdlijn}>
            {laatsteFout && (
              <div className={`${s.regel} ${s.foutRegel}`} title={laatsteFout.fout ?? undefined}>
                <span>Versturen mislukt</span>
                <span>{dt(laatsteFout.op)}</span>
              </div>
            )}
            {laatsteFout?.fout && (
              <div className={s.foutDetail}>
                {laatsteFout.ontvanger ? `Naar ${laatsteFout.ontvanger}: ` : ''}{laatsteFout.fout}
              </div>
            )}
            {offerte.sent_at && <div className={s.regel}><span>Verstuurd</span><span>{dt(offerte.sent_at)}</span></div>}
            {offerte.geopend_op && <div className={s.regel}><span>Geopend door klant</span><span>{dt(offerte.geopend_op)}</span></div>}
            {offerte.accepted_at && (
              <div className={s.regel}><span>Akkoord</span><span style={{ color: 'var(--kleur-groen)' }}>{offerte.accepted_name ?? 'klant'} · {dt(offerte.accepted_at)}</span></div>
            )}
          </div>
        )}

        <details className={s.inklap} open={!!offerte.status_notitie} style={{ marginTop: 12 }}>
          <summary>{offerte.status_notitie ? 'Situatie / notitie' : 'Situatie / notitie toevoegen'}</summary>
          <Tekstvak
            value={statusNotitie}
            onChange={e => setStatusNotitie(e.target.value)}
            placeholder="bijv. Wachten op akkoord woningcorporatie…"
            rows={2}
            aria-label="Situatie / notitie (intern)"
          />
          {statusNotitie !== (offerte.status_notitie ?? '') && (
            <Knop soort="rustig" breed onClick={saveStatusNotitie} style={{ marginTop: 8 }}>Notitie opslaan</Knop>
          )}
        </details>
      </section>

      {/* ── Link en klantportaal ── */}
      <details className={`${s.kaart} ${s.inklap}`} data-paneel="betaling">
        <summary>Link &amp; klantportaal</summary>
        {acceptUrl && (
          <div className={s.linkRij}>
            <Invoer value={acceptUrl} readOnly onFocus={e => e.target.select()} aria-label="Link voor de klant" />
            <Knop soort="rustig" onClick={kopieerLink} aria-label="Link kopiëren" title="Kopiëren">
              <Icon name={linkGekopieerd ? 'check' : 'copy'} size={16} />
            </Knop>
          </div>
        )}
        {acceptUrl && !waNummer(offerte.klant_tel) && (
          <p className={s.klein} style={{ marginTop: 8 }}>Geen (geldig) mobiel nummer bij de klant — bij WhatsApp kies je het contact zelf.</p>
        )}
        <PortaalOpenKnop
          klantId={offerte.klant_id}
          naar={offerte.status === 'concept' ? undefined : `/klant/offerte/${offerteId}`}
          className={knopKlasse('rustig', { breed: true })}
          style={{ marginTop: 10 }}
        />
        {offerte.status === 'concept' && (
          <p className={s.klein} style={{ marginTop: 8 }}>Concept: de offerte staat pas in het klantportaal als hij verstuurd is (mailen, WhatsApp of “Markeer als verstuurd”).</p>
        )}
      </details>

      {/* ── Facturen ── */}
      <section className={s.kaart} data-paneel="betaling" aria-labelledby="kop-facturen">
        <h2 id="kop-facturen" className={s.subKop}>Facturen</h2>
        {facturen.length > 0 ? (
          <div>
            {facturen.map((f: any) => (
              <Link key={f.id} href={`/facturen/${f.id}`} className={s.lijstLink}>
                <strong>{soortNaam(f)} {f.factuurnummer ?? '(concept)'}</strong>
                <StatusLabel status={factuurStatus(f.status)} klein>{f.status}</StatusLabel>
              </Link>
            ))}
          </div>
        ) : kanFactureren ? (
          <Knop soort="rustig" breed onClick={maakFactuur} bezig={factuurBezig} bezigTekst="Aanmaken…" icoon={<Icon name="receipt" size={16} />}>
            {is5050 ? 'Facturen aanmaken (voorschot + eind)' : 'Factuur aanmaken'}
          </Knop>
        ) : (
          <p className={s.klein}>Nog geen factuur. Factureren kan zodra de offerte verstuurd is.</p>
        )}

        {/* Online betaallinks via Moneybird: alleen als BETAAL_IDEAL=aan */}
        {idealAan && (
          <>
            <hr className={s.scheiding} style={{ margin: '14px 0' }} />
            <h3 className={s.subKop} style={{ fontSize: '.9375rem' }}>Online betaling (Moneybird)</h3>
            {offerte.betaal_url ? (
              <div className={s.stapel} style={{ gap: 8 }}>
                <div className={s.linkRij}>
                  <Invoer value={offerte.betaal_url} readOnly aria-label="Betaallink termijn 1" />
                  <Knop soort="rustig" title="Kopiëren" aria-label="Betaallink termijn 1 kopiëren" onClick={() => navigator.clipboard.writeText(offerte.betaal_url)}>
                    <Icon name="copy" size={16} />
                  </Knop>
                </div>
                {offerte.betaling_50_50 && offerte.betaal_url_2 && (
                  <div className={s.linkRij}>
                    <Invoer value={offerte.betaal_url_2} readOnly aria-label="Betaallink termijn 2" />
                    <Knop soort="rustig" title="Kopiëren" aria-label="Betaallink termijn 2 kopiëren" onClick={() => navigator.clipboard.writeText(offerte.betaal_url_2)}>
                      <Icon name="copy" size={16} />
                    </Knop>
                  </div>
                )}
              </div>
            ) : (
              <div className={s.stapel} style={{ gap: 8 }}>
                <Knop soort="rustig" breed onClick={() => maakBetaallinks(false)} bezig={betaallinkLoading} bezigTekst="Bezig…" icoon={<Icon name="payments" size={16} />}>
                  Betaallink — volledig bedrag
                </Knop>
                <Knop soort="rustig" breed onClick={() => maakBetaallinks(true)} bezig={betaallinkLoading} bezigTekst="Bezig…" icoon={<Icon name="payments" size={16} />}>
                  Betaallink — 50% voorschot
                </Knop>
              </div>
            )}
            <p className={s.klein} style={{ marginTop: 8 }}>Maakt de factuur aan en zet hem in Moneybird; de klant betaalt via iDEAL of overschrijving.</p>
          </>
        )}
      </section>

      {/* ── Werkafspraken (losse documenten) ── */}
      <section className={s.kaart} data-paneel="afspraken" aria-labelledby="kop-wa-doc">
        <div className={s.kopMetActie}>
          <h2 id="kop-wa-doc" className={s.subKop}>Werkafspraak-documenten</h2>
          <Knop soort="tekst" onClick={maakAfspraak} bezig={maakAfspraakLoading} bezigTekst="Aanmaken…">+ nieuw</Knop>
        </div>
        {afspraken.length === 0 && <p className={s.klein}>Nog geen los werkafspraak-document.</p>}
        {afspraken.map((a: any) => (
          <Link key={a.id} href={`/afspraken/${a.id}`} className={s.lijstLink}>
            <strong>{werkafspraakNr(a)}</strong>
            <span className={s.klein}>{a.sent_at ? `verstuurd ${formatDatum(a.sent_at)}` : 'niet verstuurd'}</span>
          </Link>
        ))}
      </section>

      <details className={`${s.kaart} ${s.inklap}`} data-paneel="betaling">
        <summary>Meer opties</summary>
        <Knop soort="gevaar" breed onClick={deleteOfferte} disabled={!magVerwijderen}
          uitReden="Verwijderen kan alleen bij een concept dat nooit verstuurd is" icoon={<Icon name="trash" size={16} />}>
          Offerte verwijderen
        </Knop>
      </details>

      {/* ── Onderbalk (telefoon/tablet): totaal + Opslaan + Voorbeeld + Versturen ── */}
      <div className={s.balk} role="region" aria-label="Totaal en versturen">
        {bericht ? (
          <p className={`${s.balkMelding} ${bericht.ok ? s.ok : s.nok}`} role="status">{bericht.tekst}</p>
        ) : versturenUit ? (
          <p className={`${s.balkMelding} ${s.let}`}>{versturenUit}.</p>
        ) : null}
        <div className={s.balkTotaal}>
          <span>Totaal incl. btw{is5050 ? ' · 50/50' : ''}</span>
          <strong>{formatEuro(totalen.inclBtw)}</strong>
        </div>
        <div className={s.balkKnoppen}>
          <Knop soort="rustig" type="submit" form={OFFERTE_FORM_ID} bezig={opslaan?.bezig}
            disabled={!!opslaan?.fout} uitReden={opslaanUit} redenAlleenTitel>
            Opslaan
          </Knop>
          {voorbeeldKnop}
          {versturenKnop()}
        </div>
      </div>
    </aside>
  )
}
