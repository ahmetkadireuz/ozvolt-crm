'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { formatEuro } from '@/lib/utils'
import Icon from '@/components/Icon'
import PortaalOpenKnop from '@/components/PortaalOpenKnop'
import { formatDatum, formatDatumTijd, vandaagSleutel, vervalSleutel } from '@/lib/tijd'
import { DefinitiefMaken, EindfactuurVersturen, DEFINITIEF_UITLEG, type EindfactuurInfo } from './DefinitiefKnoppen'

export default function FactuurActions({ factuur, factuurId, totalen, mbConfigured = false, tikkie = { aan: false, geldig: false }, rabo = null, eindfactuur = null }: { factuur: any; factuurId: number; totalen: any; mbConfigured?: boolean; tikkie?: { aan: boolean; geldig: boolean }; rabo?: RaboInfo | null; eindfactuur?: EindfactuurInfo | null }) {
  const router = useRouter()

  const isCredit = factuur.soort === 'credit'
  const vervallen = factuur.status === 'vervallen'
  const heeftNummer = !!factuur.factuurnummer

  async function updateStatus(status: string) {
    if (factuur.status === 'concept' && status !== 'concept'
      && !confirm(`${DEFINITIEF_UITLEG} De factuurdatum wordt vandaag. Doorgaan?`)) return
    const res = await fetch(`/api/facturen/${factuurId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) alert(data?.error ?? 'Status wijzigen mislukt')
    else if (data?.moneybird?.error) alert('Status bijgewerkt, maar Moneybird-sync mislukt: ' + data.moneybird.error + '\nDe nachtelijke controle probeert het opnieuw.')
    router.refresh()
  }

  async function versturen() {
    const vraag = isCredit
      ? 'Creditnota per e-mail versturen naar de klant? De PDF wordt bijgevoegd.'
      : factuur.status === 'concept'
        ? `Betaalnota per e-mail versturen naar de klant? De PDF wordt bijgevoegd.\n\n${DEFINITIEF_UITLEG} De factuurdatum wordt vandaag.`
        : 'Betaalnota per e-mail versturen naar de klant? De PDF wordt bijgevoegd.'
    if (!confirm(vraag)) return
    const res = await fetch(`/api/facturen/${factuurId}/versturen`, { method: 'POST' })
    const data = await res.json().catch(() => ({}))
    if (data.ok) {
      const meldingen = [
        data.tikkie?.fout ? 'zonder online betaallink: ' + data.tikkie.fout : null,
        data.moneybird?.error ? 'Moneybird-sync mislukt: ' + data.moneybird.error + ' (wordt vannacht opnieuw geprobeerd)' : null,
      ].filter(Boolean)
      alert(meldingen.length
        ? `${isCredit ? 'Creditnota' : 'Factuur'} gemaild naar ${data.naar}, maar ${meldingen.join('; ')}`
        : `${isCredit ? 'Creditnota' : 'Factuur'} gemaild naar ${data.naar}.`)
    }
    else alert('Versturen mislukt — de factuur is níet verstuurd en de status is niet gewijzigd.'
      + (data.factuurnummer && factuur.status === 'concept' ? ` Het nummer ${data.factuurnummer} ligt wel vast; probeer opnieuw te versturen.` : '')
      + '\n\n' + (data.error ?? 'Onbekende fout'))
    router.refresh()
  }

  async function crediteren() {
    const reden = prompt(`Factuur ${factuur.factuurnummer} crediteren?\n\nEr komt een creditnota met een eigen nummer (alle regels negatief). Die gaat naar Moneybird en kun je daarna mailen.${factuur.status === 'betaald' ? '\n\nDeze factuur is al betaald: betaal het bedrag daarna terug aan de klant.' : ''}\n\nReden (optioneel):`, '')
    if (reden === null) return
    const res = await fetch(`/api/facturen/${factuurId}/crediteren`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reden }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) { alert(data?.error ?? 'Crediteren mislukt'); return }
    if (data?.moneybird?.error) alert('Creditnota gemaakt, maar Moneybird-sync mislukt: ' + data.moneybird.error)
    router.push(`/facturen/${data.creditId}`)
  }

  async function terugbetaald() {
    const datum = prompt('Op welke datum is het bedrag aan de klant terugbetaald? (JJJJ-MM-DD)', new Date().toISOString().slice(0, 10))
    if (datum === null) return
    const res = await fetch(`/api/facturen/${factuurId}/terugbetaald`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ datum }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) alert(data?.error ?? 'Opslaan mislukt')
    else if (typeof data?.moneybird === 'string' && data.moneybird.startsWith('overgeslagen')) {
      alert('Vastgelegd. Er is geen tussenrekening ingesteld (MONEYBIRD_REKENING_HANDMATIG): letter de terugbetaling in Moneybird zelf af.')
    }
    router.refresh()
  }

  async function zetVervallen() {
    const reden = prompt(`Factuur ${factuur.factuurnummer ?? ''} op vervallen zetten?\n\nHet nummer blijft bestaan, de factuur telt niet mee in de omzet en gaat niet naar Moneybird. Dit kan niet ongedaan gemaakt worden.\n\nReden (verplicht):`, '')
    if (reden === null) return
    if (reden.trim().length < 3) { alert('Vul een reden in'); return }
    const res = await fetch(`/api/facturen/${factuurId}/vervallen`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reden }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) alert(data?.error ?? 'Vervallen mislukt')
    router.refresh()
  }

  async function syncMoneybird() {
    const res = await fetch('/api/moneybird/sync-factuur', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ factuurId }),
    })
    const data = await res.json()
    if (res.ok) {
      alert('✅ Factuur staat nu in Moneybird!')
      router.refresh()
    } else {
      alert('❌ ' + (data.error ?? 'Moneybird sync mislukt'))
    }
  }

  const [refreshBezig, setRefreshBezig] = useState(false)
  async function refreshMoneybirdStatus() {
    if (!factuur.moneybird_id) return
    setRefreshBezig(true)
    try {
      const res = await fetch('/api/moneybird/refresh-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ factuurId }),
      })
      const data = await res.json()
      if (res.ok) {
        if (data.statusVeranderd) alert(`Status bijgewerkt: ${data.nieuweStatus}`)
        router.refresh()
      } else {
        alert('❌ ' + (data.error ?? 'Status ophalen mislukt'))
      }
    } finally {
      setRefreshBezig(false)
    }
  }

  async function deleteFactuur() {
    if (!confirm(`Concept${factuur.factuurnummer ? ' ' + factuur.factuurnummer : ''} definitief verwijderen?`)) return
    const res = await fetch(`/api/facturen/${factuurId}`, { method: 'DELETE' })
    if (!res.ok) {
      const d = await res.json().catch(() => ({}))
      alert(d.error ?? 'Verwijderen mislukt')
      router.refresh()
      return
    }
    router.push('/facturen')
  }

  // Een definitieve factuur gaat nooit terug naar concept; vervallen gaat via de knop (met reden)
  const STATUSES = heeftNummer && !String(factuur.factuurnummer).startsWith('TEST-')
    ? ['verstuurd', 'betaald', 'te_laat'] : ['concept', 'verstuurd', 'betaald', 'te_laat']
  const STATUS_LABELS: Record<string, string> = {
    concept: 'Concept', verstuurd: 'Verstuurd', betaald: 'Betaald', te_laat: 'Te laat',
  }
  const statusVast = vervallen || isCredit
  const magCrediteren = heeftNummer && factuur.status !== 'concept' && !vervallen && !isCredit && !factuur.creditnota
  const magVervallen = !vervallen && !isCredit && factuur.status !== 'betaald' && !factuur.tikkie_betaald_op && !factuur.moneybird_id && (heeftNummer || factuur.status !== 'concept')

  // Kalenderrekenen in Nederlandse dagen (zelfde regel als het dashboard: te laat vanaf de dag ná de vervaldatum)
  const vervalDatum = vervalSleutel(factuur.factuurdatum, factuur.betalingstermijn ?? 14)

  const teLaat = factuur.status === 'verstuurd' && vervalDatum < vandaagSleutel()
  const toonBetalen = !!rabo || !!factuur.tikkie_url || !!factuur.tikkie_betaald_op
  const soort: string = factuur.soort ?? 'normaal'
  const planOpen = soort === 'voorschot' || soort === 'eind' || !!factuur.betaling_50_50
  const eindConcept = soort === 'eind' && factuur.status === 'concept'

  return (
    <div className="doc-zij">
      {/* Overzicht: bedrag, status en de hoofdactie */}
      <section className="zk zk-overzicht" aria-label="Overzicht">
        <div className="zk-label">{isCredit ? 'Creditnota' : 'Totaal'} incl. {Number(factuur.btw_pct)}% btw</div>
        <div className="zk-bedrag">{formatEuro(totalen.inclBtw)}</div>
        {!isCredit && !vervallen && (
          <div style={{ fontSize: '.8rem', marginTop: 4, color: teLaat ? 'var(--red)' : 'var(--text-soft)', fontWeight: teLaat ? 700 : 400 }}>
            {teLaat ? 'Te laat · ' : ''}Vervalt {formatDatum(vervalDatum)}
          </div>
        )}
        {!heeftNummer && (
          <div className="zk-uitleg">Concept: nog geen factuurnummer. Het nummer en de factuurdatum komen bij versturen, een betaallink of “Definitief maken”. Opslaan laat hem concept.</div>
        )}

        <hr className="zk-scheiding" />
        <div className="zk-label" style={{ marginBottom: 6 }}>Status</div>
        {statusVast ? (
          <div style={{ fontSize: '.84rem', fontWeight: 700 }}>
            {vervallen ? 'Vervallen' : factuur.status === 'betaald' ? 'Afgerond' : factuur.status === 'terug_te_betalen' ? 'Terug te betalen aan de klant' : STATUS_LABELS[factuur.status] ?? factuur.status}
            {factuur.status === 'terug_te_betalen' && (
              <button type="button" className="btn btn-primary btn-sm" onClick={terugbetaald} style={{ width: '100%', justifyContent: 'center', marginTop: 8 }}>
                <Icon name="check" size={16} />
                Terugbetaald
              </button>
            )}
          </div>
        ) : (
          <div className="seg" role="group" aria-label="Status">
            {STATUSES.map(s => (
              <button key={s} type="button" className="seg-knop" onClick={() => updateStatus(s)}
                disabled={factuur.status === s} aria-pressed={factuur.status === s}>
                {STATUS_LABELS[s]}
              </button>
            ))}
          </div>
        )}

        {!vervallen && (
          <>
            <hr className="zk-scheiding" />
            {eindConcept && eindfactuur ? (
              // 50/50: de eindfactuur gaat pas bij oplevering de deur uit (keuze b)
              <EindfactuurVersturen info={eindfactuur} compact />
            ) : (
              <div className="zk-knoppen">
                <button type="button" className="btn btn-primary" onClick={versturen} disabled={!factuur.klant_email}>
                  <Icon name="send" size={16} />
                  {isCredit ? 'Creditnota mailen' : factuur.status === 'concept' ? 'Factuur versturen' : 'Opnieuw versturen'}
                </button>
              </div>
            )}
            {factuur.status === 'concept' && !isCredit && (
              <div style={{ marginTop: 8 }}>
                <DefinitiefMaken factuurId={factuurId}
                  uitReden={eindConcept ? (eindfactuur?.blokkade ? `Kan nog niet: ${eindfactuur.blokkade}` : null)
                    : totalen.inclBtw > 0 ? null : 'Vul eerst de factuurregels in'} />
              </div>
            )}
            {/* Voorschotfactuur: de eindfactuur bij oplevering versturen */}
            {factuur.soort === 'voorschot' && eindfactuur?.concept && (
              <div style={{ marginTop: 12 }}>
                <div className="zk-label" style={{ marginBottom: 6 }}>Eindfactuur (bij oplevering)</div>
                <EindfactuurVersturen info={eindfactuur} compact />
                <p className="zk-uitleg" style={{ marginTop: 6 }}>
                  De eindfactuur blijft een concept zonder nummer tot je hem verstuurt. <a href={`/facturen/${eindfactuur.eindId}`}>Eindfactuur bekijken</a>
                </p>
              </div>
            )}
            {!factuur.klant_email && <div className="zk-uitleg">De klant heeft geen e-mailadres; deel de factuur via het klantportaal.</div>}
          </>
        )}

        {/* Boekhouding: één compacte regel */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: '.8rem', color: 'var(--text-mute)' }}>
          <Icon name="book" size={14} />
          {vervallen || factuur.is_demo ? (
            <span>{vervallen ? 'Vervallen: gaat niet naar Moneybird' : 'Test-/demofactuur: gaat niet naar Moneybird'}</span>
          ) : factuur.moneybird_id ? (
            <>
              <span style={{ flex: 1 }}>In Moneybird</span>
              {factuur.moneybird_url && <a href={factuur.moneybird_url} target="_blank" rel="noopener noreferrer" className="vd-meer">Openen</a>}
              <button type="button" className="vd-meer" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, font: 'inherit', fontWeight: 600 }}
                onClick={refreshMoneybirdStatus} disabled={refreshBezig}>{refreshBezig ? 'Bezig…' : 'Status ophalen'}</button>
            </>
          ) : !mbConfigured ? (
            <span>Moneybird is niet gekoppeld</span>
          ) : !heeftNummer || factuur.status === 'concept' ? (
            <span>Concept: gaat naar Moneybird zodra hij definitief is</span>
          ) : (
            <>
              <span style={{ flex: 1, color: factuur.moneybird_sync_fout ? 'var(--red)' : undefined }} title={factuur.moneybird_sync_fout ?? undefined}>
                {factuur.moneybird_sync_fout ? 'Niet in Moneybird (sync mislukt)' : 'Nog niet in Moneybird'}
              </span>
              <button type="button" className="vd-meer" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, font: 'inherit', fontWeight: 600 }}
                onClick={syncMoneybird}>Opnieuw</button>
            </>
          )}
        </div>
        {factuur.moneybird_id && factuur.status === 'betaald' && !factuur.moneybird_betaling_op && factuur.betaald_via && factuur.betaald_via !== 'creditnota' && (
          <div className="zk-uitleg">Betaling staat nog niet in Moneybird; de nachtelijke sync probeert het opnieuw.</div>
        )}
      </section>

      {/* Betalen: Rabo-betaallink en eventueel een oude Tikkie */}
      {toonBetalen && (
        <section className="zk" aria-label="Betalen">
          <h2 className="zk-kop">Betalen</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {rabo && <RaboBlok factuurId={factuurId} rabo={rabo} />}
            {/* Alleen voor een al bestaande Tikkie (verstuurd vóór de overstap); nieuwe Tikkies worden niet meer gemaakt */}
            <TikkieBlok factuur={factuur} factuurId={factuurId} tikkie={tikkie} />
          </div>
        </section>
      )}

      <PortaalLink factuur={factuur} factuurId={factuurId} bedrag={totalen.inclBtw} />

      {/* 50/50 betaalplan, crediteren, vervallen en verwijderen: minder vaak nodig, daarom inklapbaar */}
      <details className="zk zk-meer" open={planOpen && !isCredit}>
        <summary>{planOpen && !isCredit ? '50/50 betaalplan' : 'Meer opties'}</summary>
        {!isCredit && <Betaalplan5050 factuurId={factuurId} factuur={factuur} />}
        {magCrediteren && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={crediteren} style={{ width: '100%', justifyContent: 'center', marginTop: 12 }}>
            <Icon name="refresh" size={16} />
            Crediteren
          </button>
        )}
        {magVervallen && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={zetVervallen} style={{ width: '100%', justifyContent: 'center', marginTop: 8 }}>
            <Icon name="x" size={16} />
            Op vervallen zetten
          </button>
        )}
        {factuur.verwijder_blokkade ? (
          !vervallen && !isCredit && (
            <p className="zk-uitleg" style={{ marginTop: 12 }}>
              <Icon name="alert-circle" size={14} /> Niet te verwijderen: {factuur.verwijder_blokkade}
            </p>
          )
        ) : (
          <button type="button" className="btn btn-danger-outline btn-sm" onClick={deleteFactuur} style={{ width: '100%', justifyContent: 'center', marginTop: 12 }}>
            <Icon name="trash" size={16} />
            Concept verwijderen
          </button>
        )}
      </details>
    </div>
  )
}

function Betaalplan5050({ factuurId, factuur }: { factuurId: number; factuur: any }) {
  const router = useRouter()
  const [bezig, setBezig] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const soort: string = factuur.soort ?? 'normaal'
  const gesplitst = soort === 'voorschot' || soort === 'eind'
  const gekoppeld = factuur.gekoppelde_factuur as { id: number; factuurnummer: string; status: string } | null
  const oudeStijl = !gesplitst && !!factuur.betaling_50_50
  // Splitsen/terugdraaien kan zolang de factuur niet in Moneybird staat en niet betaald is
  const blokkade = factuur.moneybird_id ? 'staat al in Moneybird' : (factuur.status === 'betaald' || factuur.tikkie_betaald_op) ? 'is al betaald'
    : factuur.status !== 'concept' ? 'is al verstuurd (crediteer hem en maak een nieuwe factuur)' : null
  // Terugdraaien kan ook niet als de ándere helft al betaald is (de server weigert het dan ook)
  const andereBetaald = gesplitst && !!gekoppeld && gekoppeld.status !== 'concept'

  async function wissel() {
    const vraag = gesplitst
      ? 'Splitsing terugdraaien? De eindfactuur wordt verwijderd en deze factuur krijgt weer alle regels.'
      : 'Factuur splitsen in een voorschotfactuur (50%, deze factuur) en een eindfactuur (restant)? Vul eerst alle regels in.'
    if (!confirm(vraag)) return
    setBezig(true)
    setError(null)
    const res = await fetch(`/api/facturen/${factuurId}/50-50`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: !gesplitst }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) setError(data?.error ?? 'Kon niet opslaan')
    else if (gesplitst && soort === 'eind' && gekoppeld) router.push(`/facturen/${gekoppeld.id}`)
    else router.refresh()
    setBezig(false)
  }

  return (
    <div>
      <div style={{ fontSize: '.8rem', color: 'var(--text-mute)', lineHeight: 1.55 }}>
        {soort === 'voorschot' && <>Dit is de <strong>voorschotfactuur</strong> (50%). Het restant staat op de eindfactuur; die blijft een concept zonder nummer tot je hem bij oplevering verstuurt (“Eindfactuur versturen”).</>}
        {soort === 'eind' && <>Dit is de <strong>eindfactuur</strong>. Het voorschot staat als aftrekregel op de factuur.{factuur.status === 'concept' && ' Nog niet zichtbaar voor de klant en nog geen nummer: verstuur hem bij oplevering met “Eindfactuur versturen” (factuurdatum vandaag, termijn zoals ingesteld bij Boekhouding).'}</>}
        {soort === 'normaal' && !oudeStijl && !blokkade && 'Klant betaalt in 1x. Splitsen maakt een voorschotfactuur (50% bij start) en een eindfactuur (50%, verstuur je bij oplevering met de termijn zoals ingesteld bij Boekhouding).'}
        {soort === 'normaal' && !oudeStijl && blokkade && `Klant betaalt in 1x. Splitsen kan niet meer: deze factuur ${blokkade}.`}
        {oudeStijl && 'Oude 50/50-werkwijze (twee betaallinks op één factuur). Laat deze factuur zo afhandelen.'}
      </div>
      {gekoppeld && (
        <a href={`/facturen/${gekoppeld.id}`} style={{ display: 'inline-block', marginTop: 8, fontSize: 12, color: 'var(--tint-blue)', fontWeight: 700 }}>
          {soort === 'voorschot' ? 'Eindfactuur' : 'Voorschotfactuur'} {gekoppeld.factuurnummer ?? '(concept)'} →
        </a>
      )}
      {andereBetaald && !blokkade && gekoppeld && (
        <div style={{ fontSize: 11, color: 'var(--text-mute)', marginTop: 8, lineHeight: 1.5 }}>
          Terugdraaien kan niet meer: factuur {gekoppeld.factuurnummer ?? 'Concept'} is al {gekoppeld.status === 'betaald' ? 'betaald' : 'verstuurd'}.
        </div>
      )}
      {!oudeStijl && !blokkade && !andereBetaald && (
        <button type="button" className="btn btn-ghost btn-sm" style={{ width: '100%', justifyContent: 'center', marginTop: 10 }} onClick={wissel} disabled={bezig}>
          {bezig ? 'Bezig…' : gesplitst ? 'Splitsing terugdraaien' : 'Splits in voorschot + eindfactuur'}
        </button>
      )}
      {error && <div style={{ marginTop: 8, fontSize: 12, color: '#dc2626' }}>{error}</div>}
    </div>
  )
}

function PortaalLink({ factuur, factuurId, bedrag }: { factuur: any; factuurId: number; bedrag: number }) {
  const [link, setLink] = useState<string | null>(null)
  const [bezig, setBezig] = useState(false)
  const [gekopieerd, setGekopieerd] = useState(false)
  // Conceptfacturen zijn niet zichtbaar in het portaal; dan landt de klant op het overzicht
  const isConcept = factuur.status === 'concept' || factuur.status === 'vervallen'

  async function maakLink() {
    setBezig(true)
    const res = await fetch('/api/klant/sessie-aanmaken', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ klantId: factuur.klant_id, naar: isConcept ? undefined : `/klant/factuur/${factuurId}` }),
    })
    const data = await res.json().catch(() => ({}))
    setBezig(false)
    if (data.link) setLink(data.link)
    else alert('Link maken mislukt: ' + (data.error ?? 'Onbekende fout'))
  }

  async function kopieer() {
    if (!link) return
    await navigator.clipboard.writeText(link)
    setGekopieerd(true)
    setTimeout(() => setGekopieerd(false), 2500)
  }

  const voornaam = (factuur.klant_naam ?? '').split(' ')[0]
  const tekst = `Goedendag ${voornaam}, hier is Ozvolt Elektrotechniek. Via deze link kunt u factuur ${factuur.factuurnummer ?? ''} (${formatEuro(bedrag)}) bekijken en direct betalen: ${link}`
  const tel = (factuur.klant_tel ?? '').replace(/[^0-9+]/g, '')
  const waNum = tel.startsWith('0') ? '31' + tel.slice(1) : tel.replace(/^\+/, '')

  return (
    <details className="zk zk-meer" aria-label="Delen met klant">
      <summary>Delen met klant</summary>
      {!link ? (
        <>
          <button type="button" className="btn btn-ghost btn-sm" style={{ width: '100%', justifyContent: 'center' }} onClick={maakLink} disabled={bezig}>
            <Icon name="external" size={14} />
            {bezig ? 'Bezig…' : 'Portaallink voor klant maken'}
          </button>
          <PortaalOpenKnop
            klantId={factuur.klant_id}
            naar={isConcept ? undefined : `/klant/factuur/${factuurId}`}
            style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}
          />
          <div style={{ fontSize: '.72rem', color: 'var(--text-soft)', marginTop: 6, lineHeight: 1.5 }}>
            {isConcept
              ? 'Let op: sla de factuur eerst op (met een bedrag), dan staat hij in het portaal. De link opent nu het overzicht.'
              : 'De klant komt direct op deze factuur uit, zonder in te loggen. Link blijft een jaar geldig.'}
          </div>
        </>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <input className="form-ctrl" value={link} readOnly style={{ fontSize: '.72rem', padding: '6px 8px' }} onFocus={e => e.target.select()} />
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn btn-primary btn-sm" style={{ flex: 1, justifyContent: 'center' }} onClick={kopieer}>
              <Icon name={gekopieerd ? 'check' : 'copy'} size={14} />
              {gekopieerd ? 'Gekopieerd!' : 'Kopieer'}
            </button>
            {waNum && (
              <a href={`https://wa.me/${waNum}?text=${encodeURIComponent(tekst)}`} target="_blank" rel="noopener noreferrer"
                className="btn btn-success btn-sm" style={{ justifyContent: 'center' }} title="Via WhatsApp sturen">
                <Icon name="whatsapp" size={14} />
              </a>
            )}
            {factuur.klant_email && (
              <a href={`mailto:${factuur.klant_email}?subject=${encodeURIComponent(`Factuur ${factuur.factuurnummer} — Ozvolt Elektrotechniek`)}&body=${encodeURIComponent(tekst.replace(`, hier is Ozvolt Elektrotechniek. `, ',\n\n') + '\n\nMet vriendelijke groet,\nOzvolt Elektrotechniek')}`}
                className="btn btn-ghost btn-sm" style={{ justifyContent: 'center' }} title="Via e-mail sturen">
                <Icon name="mail" size={14} />
              </a>
            )}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLink(null)} title="Sluiten">✕</button>
          </div>
        </div>
      )}
    </details>
  )
}

function TikkieBlok({ factuur, factuurId, tikkie }: { factuur: any; factuurId: number; tikkie: { aan: boolean; geldig: boolean } }) {
  const router = useRouter()
  const [bezig, setBezig] = useState<string | null>(null)
  const [fout, setFout] = useState<string | null>(null)
  const [gekopieerd, setGekopieerd] = useState(false)
  const betaaldViaTikkie = !!factuur.tikkie_betaald_op

  async function actie(soort: 'controleren') {
    setBezig(soort)
    setFout(null)
    try {
      const res = await fetch(`/api/facturen/${factuurId}/tikkie`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actie: soort }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) setFout(data.error ?? 'Tikkie fout')
      else if (soort === 'controleren' && !data.betaald) {
        alert(data.betaaldCenten > 0 ? `Deels betaald via Tikkie: ${formatEuro(data.betaaldCenten / 100)}` : 'Nog niet betaald via Tikkie.')
      }
      router.refresh()
    } finally {
      setBezig(null)
    }
  }

  async function kopieer() {
    await navigator.clipboard.writeText(factuur.tikkie_url)
    setGekopieerd(true)
    setTimeout(() => setGekopieerd(false), 2000)
  }

  // Tikkie wordt niet meer gebruikt: alleen tonen als deze factuur al een Tikkie heeft
  if (!factuur.tikkie_url && !betaaldViaTikkie) return null
  if (!tikkie.aan && !betaaldViaTikkie) {
    return (
      <div style={{ fontSize: '.75rem', color: 'var(--text-soft)', fontStyle: 'italic' }}>
        Er staat een oude Tikkie op deze factuur, maar de Tikkie-koppeling is niet meer ingesteld
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {betaaldViaTikkie ? (
        <div style={{ fontSize: '.72rem', color: 'var(--tint-green)', fontWeight: 700 }}>
          ✓ Betaald via Tikkie ({formatDatum(factuur.tikkie_betaald_op)})
        </div>
      ) : factuur.tikkie_url && tikkie.geldig ? (
        <>
          <div style={{ fontSize: '.72rem', color: 'var(--tint-green)', fontWeight: 700 }}>✓ Tikkie actief</div>
          <div style={{ display: 'flex', gap: 6 }}>
            <input className="form-ctrl" value={factuur.tikkie_url} readOnly style={{ fontSize: '.72rem', padding: '6px 8px' }} onFocus={e => e.target.select()} />
            <button type="button" className="btn btn-ghost btn-sm" title="Kopiëren" onClick={kopieer}>
              <Icon name={gekopieerd ? 'check' : 'copy'} size={14} />
            </button>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn btn-ghost btn-sm" style={{ flex: 1, justifyContent: 'center' }} onClick={() => actie('controleren')} disabled={!!bezig}>
              <Icon name="refresh" size={14} />
              {bezig === 'controleren' ? 'Bezig…' : 'Betaling controleren'}
            </button>
          </div>
        </>
      ) : (
        <>
          <div style={{ fontSize: '.72rem', color: 'var(--tint-amber)', fontWeight: 700 }}>
            Oude Tikkie verlopen of bedrag gewijzigd — wordt niet meer getoond (er komt geen nieuwe Tikkie)
          </div>
          <button type="button" className="btn btn-ghost btn-sm" style={{ width: '100%', justifyContent: 'center' }} onClick={() => actie('controleren')} disabled={!!bezig}>
            <Icon name="refresh" size={14} />
            {bezig ? 'Bezig…' : 'Betaling oude Tikkie controleren'}
          </button>
        </>
      )}
      {fout && <div style={{ fontSize: 12, color: '#dc2626' }}>{fout}</div>}
    </div>
  )
}

export type RaboInfo = {
  link: string | null
  reden: string | null
  pogingen: { id: number; merchant_order_id: string; bedrag_centen: number; status: string; aangemaakt_op: string; afgerond_op: string | null; fout: string | null }[]
}

const POGING_KLEUR: Record<string, string> = {
  betaald: 'var(--tint-green)', afwijkend: '#dc2626', mislukt: '#dc2626', open: 'var(--tint-amber)',
  aangemaakt: 'var(--tint-amber)', geannuleerd: 'var(--text-soft)', verlopen: 'var(--text-soft)', vervangen: 'var(--text-soft)',
}

// Rabo Smart Pay: vaste betaallink + overzicht van de betaalpogingen
function RaboBlok({ factuurId, rabo }: { factuurId: number; rabo: RaboInfo }) {
  const router = useRouter()
  const [bezig, setBezig] = useState(false)
  const [melding, setMelding] = useState<string | null>(null)

  async function nagaan() {
    setBezig(true); setMelding(null)
    try {
      const res = await fetch(`/api/facturen/${factuurId}/rabo`, { method: 'POST' })
      const data = await res.json().catch(() => ({}))
      setMelding(data.melding ?? data.error ?? `HTTP ${res.status}`)
      router.refresh()
    } finally { setBezig(false) }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ fontSize: '.72rem', fontWeight: 700, color: 'var(--text-mute)' }}>iDEAL | Wero (Rabo Smart Pay)</div>
      {rabo.link ? (
        <div style={{ display: 'flex', gap: 6 }}>
          <input className="form-ctrl" value={rabo.link} readOnly style={{ fontSize: '.72rem', padding: '6px 8px' }} onFocus={e => e.currentTarget.select()} />
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigator.clipboard.writeText(rabo.link!)}>Kopieer</button>
        </div>
      ) : (
        <div style={{ fontSize: '.74rem', color: 'var(--text-soft)' }}>{rabo.reden ?? 'Geen betaallink'}</div>
      )}
      {rabo.pogingen.length > 0 && (
        <div style={{ fontSize: '.72rem', display: 'flex', flexDirection: 'column', gap: 3 }}>
          {rabo.pogingen.map(p => (
            <div key={p.id} title={p.fout ?? p.merchant_order_id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ color: 'var(--text-soft)' }}>{formatDatumTijd(p.aangemaakt_op)} · {formatEuro(p.bedrag_centen / 100)}</span>
              <strong style={{ color: POGING_KLEUR[p.status] ?? 'var(--text)' }}>{p.status}</strong>
            </div>
          ))}
          <button type="button" className="btn btn-ghost btn-sm" onClick={nagaan} disabled={bezig} style={{ marginTop: 4 }}>
            {bezig ? 'Bezig…' : 'Status nagaan bij Rabo'}
          </button>
        </div>
      )}
      {melding && <div style={{ fontSize: '.72rem', color: 'var(--text-mute)' }}>{melding}</div>}
    </div>
  )
}
