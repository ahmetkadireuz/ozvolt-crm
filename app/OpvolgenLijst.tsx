'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Icon from '@/components/Icon'
import { isMobielApparaat, waNummer, whatsAppLink } from '@/lib/whatsapp'
import { herinneringMailto, herinneringTekst, type OpvolgItem } from '@/lib/opvolgen-teksten'

/* Opvolgen op Vandaag. WhatsApp en Mail openen alleen een link (wa.me / mailto) die Ahmet zelf
   verstuurt; er gaat nooit automatisch iets de deur uit. Bij openen leggen we de opvolging vast
   (factuur_log of verzendlog). "Later" verbergt het item 3 dagen. */

const LABEL: Record<OpvolgItem['soort'], { chip: string; tekst: string }> = {
  factuur: { chip: 'chip-rood', tekst: 'Te laat' },
  verloopt: { chip: 'chip-amber', tekst: 'Verloopt' },
  offerte: { chip: 'chip-blauw', tekst: 'Offerte' },
}

const euro = (n: number) => new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' }).format(n)
const dagen = (n: number) => (n === 1 ? '1 dag' : `${n} dagen`)
const datumKort = (iso: string) => new Date(iso).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', timeZone: 'Europe/Amsterdam' })

function uitleg(i: OpvolgItem): string {
  if (i.soort === 'factuur') return `Factuur ${i.nummer} · ${i.dagen > 0 ? `${dagen(i.dagen)} over de vervaldatum` : 'vandaag vervallen'}`
  if (i.soort === 'verloopt') return `Offerte ${i.nummer} · ${i.dagen === 0 ? 'verloopt vandaag' : `verloopt over ${dagen(i.dagen)}`}`
  return `Offerte ${i.nummer} · ${dagen(i.dagen)} geleden verstuurd, nog geen reactie`
}

async function post(url: string, body: unknown) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  if (!r.ok) throw new Error((await r.json().catch(() => ({})))?.error ?? 'Mislukt')
  return r.json()
}

function Regel({ item, toonBedrag, onLater }: { item: OpvolgItem; toonBedrag: boolean; onLater: (i: OpvolgItem) => void }) {
  const nummer = waNummer(item.telefoon)
  const tekst = herinneringTekst(item)
  // Server rendert de wa.me-link; op telefoons daarna de app-link (zoals WhatsAppKnop bij offertes)
  const [waHref, setWaHref] = useState(() => whatsAppLink(nummer, tekst, false))
  const [mobiel, setMobiel] = useState(false)
  const [herinnerd, setHerinnerd] = useState(item.laatstHerinnerd)
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState<string | null>(null)
  useEffect(() => {
    const m = isMobielApparaat()
    setMobiel(m)
    setWaHref(whatsAppLink(nummer, tekst, m))
  }, [nummer, tekst])

  function geopend(kanaal: 'whatsapp' | 'mail') {
    setHerinnerd(new Date().toISOString())
    post('/api/vandaag/opvolging', { doc: item.doc, id: item.refId, kanaal }).catch(() => { /* loggen mag het openen niet blokkeren */ })
  }

  async function later() {
    setBezig(true); setFout(null)
    try { await post('/api/vandaag/uitstellen', { soort: item.soort, id: item.refId }); onLater(item) }
    catch (e) { setFout(e instanceof Error ? e.message : 'Mislukt'); setBezig(false) }
  }

  const l = LABEL[item.soort]
  const wie = [item.klantNaam, item.project].filter(Boolean).join(' · ')
  return (
    <li className="vd-opvolg">
      <div className="vd-opvolg-kop">
        <span className={`vd-chip ${l.chip}`}>{l.tekst}</span>
        <div className="vd-actie-tekst">
          <Link href={item.href} className="vd-actie-titel vd-link">{wie || 'Onbekende klant'}</Link>
          <span className="vd-actie-uitleg">
            {uitleg(item)}
            {toonBedrag && <> · <span className="vd-bedrag">{euro(item.bedrag)}</span></>}
          </span>
          {(item.doc === 'offerte' || herinnerd) && (
            <span className="vd-actie-uitleg">
              {item.doc === 'offerte' && (item.geopendOp ? `Geopend door klant op ${datumKort(item.geopendOp)}` : 'Nog niet geopend door de klant')}
              {item.doc === 'offerte' && herinnerd && ' · '}
              {herinnerd && `Laatst herinnerd ${datumKort(herinnerd)}`}
            </span>
          )}
        </div>
      </div>
      <div className="vd-opvolg-knoppen">
        {nummer ? (
          <a href={waHref} className="vd-actie-knop vd-knop-wa" onClick={() => geopend('whatsapp')}
            {...(mobiel ? {} : { target: '_blank', rel: 'noopener noreferrer' })}>
            <Icon name="whatsapp" size={15} /> WhatsApp
          </a>
        ) : (
          <button type="button" className="vd-actie-knop" disabled title="Geen geldig telefoonnummer bij deze klant">
            <Icon name="whatsapp" size={15} /> WhatsApp
          </button>
        )}
        {item.email ? (
          <a href={herinneringMailto(item)} className="vd-actie-knop" onClick={() => geopend('mail')}>
            <Icon name="mail" size={15} /> Mail
          </a>
        ) : (
          <button type="button" className="vd-actie-knop" disabled title="Geen e-mailadres bij deze klant">
            <Icon name="mail" size={15} /> Mail
          </button>
        )}
        <button type="button" className="vd-actie-knop vd-knop-later" onClick={later} disabled={bezig} title="3 dagen verbergen">
          <Icon name="clock" size={15} /> Later
        </button>
      </div>
      {!nummer && <p className="vd-opvolg-hulp">Geen geldig telefoonnummer: WhatsApp kan niet.</p>}
      {fout && <p className="vd-opvolg-hulp" role="alert">{fout}</p>}
    </li>
  )
}

export default function OpvolgenLijst({ items, toonBedrag, meer }: { items: OpvolgItem[]; toonBedrag: boolean; meer: number }) {
  const [verborgen, setVerborgen] = useState<Set<string>>(new Set())
  const zichtbaar = items.filter(i => !verborgen.has(i.sleutel))
  if (zichtbaar.length === 0) {
    return <p className="vd-leeg"><Icon name="check-circle" size={18} /> Niemand om op te volgen.</p>
  }
  return (
    <>
      <ul className="vd-lijst">
        {zichtbaar.map(i => (
          <Regel key={i.sleutel} item={i} toonBedrag={toonBedrag} onLater={x => setVerborgen(v => new Set(v).add(x.sleutel))} />
        ))}
      </ul>
      {meer > 0 && <p className="vd-actie-uitleg" style={{ marginTop: 8 }}>…en nog {meer}.</p>}
    </>
  )
}
