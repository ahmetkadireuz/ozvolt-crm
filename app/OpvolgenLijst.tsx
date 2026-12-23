'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Icon from '@/components/Icon'
import { isMobielApparaat, waNummer, whatsAppLink } from '@/lib/whatsapp'
import { herinneringMailto, herinneringTekst, type OpvolgItem } from '@/lib/opvolgen-teksten'

/* Opvolgen op Vandaag. WhatsApp en Mail openen alleen een link (wa.me / mailto) die Ahmet zelf
   verstuurt; er gaat nooit automatisch iets de deur uit. Bij openen leggen we de opvolging vast
   (factuur_log of verzendlog). "Later" verbergt het item 3 dagen.
   Telefoon: maximaal 2 items, de rest achter "Nog N tonen" (CSS). */

const LABEL: Record<OpvolgItem['soort'], { chip: string; tekst: string }> = {
  factuur: { chip: 'chip-rood', tekst: 'Te laat' },
  offerte: { chip: 'chip-oranje', tekst: 'Offerte' },
  verloopt: { chip: 'chip-blauw', tekst: 'Verloopt' },
}

const euro = (n: number) => new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' }).format(n)
const dagen = (n: number) => (n === 1 ? '1 dag' : `${n} dagen`)
const datumKort = (iso: string) => new Date(iso).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', timeZone: 'Europe/Amsterdam' })
const datumLang = (sleutel: string) => new Date(`${sleutel.slice(0, 10)}T12:00:00Z`).toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Amsterdam' })

function details(i: OpvolgItem, toonBedrag: boolean): string {
  const delen = [i.soort === 'factuur' ? `Factuur ${i.nummer}` : i.nummer]
  if (toonBedrag) delen.push(euro(i.bedrag))
  if (i.soort === 'factuur') delen.push(i.dagen > 0 ? `${dagen(i.dagen)} over de vervaldatum` : 'vandaag vervallen')
  else if (i.soort === 'verloopt') delen.push(i.datum ? `geldig tot ${datumLang(i.datum)}` : `verloopt over ${dagen(i.dagen)}`)
  else delen.push(`${dagen(i.dagen)} geen reactie`)
  if (i.doc === 'offerte') delen.push(i.geopendOp ? `geopend ${datumKort(i.geopendOp)}` : 'niet geopend')
  return delen.join(' · ')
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
  const werk = [item.project, item.plaats].filter(Boolean).join(', ')
  return (
    <li className="vd-opvolg">
      <span className={`vd-chip ${l.chip}`}>{l.tekst}</span>
      <div className="vd-actie-tekst">
        <Link href={item.href} className="vd-actie-titel vd-link">{[item.klantNaam || 'Onbekende klant', werk].filter(Boolean).join(' · ')}</Link>
        <span className="vd-actie-uitleg vd-bedrag" style={{ whiteSpace: 'normal' }}>{details(item, toonBedrag)}</span>
        {herinnerd && <span className="vd-actie-uitleg">Laatst herinnerd {datumKort(herinnerd)}</span>}
        {!nummer && <span className="vd-opvolg-hulp">Geen geldig telefoonnummer: WhatsApp kan niet.</span>}
        {fout && <span className="vd-opvolg-hulp" role="alert">{fout}</span>}
      </div>
      <div className="vd-opvolg-knoppen">
        {nummer ? (
          <a href={waHref} className="vd-ok vd-ok-wa" onClick={() => geopend('whatsapp')}
            {...(mobiel ? {} : { target: '_blank', rel: 'noopener noreferrer' })}>
            <Icon name="whatsapp" size={15} /> WhatsApp
          </a>
        ) : (
          <button type="button" className="vd-ok vd-ok-wa" disabled title="Geen geldig telefoonnummer bij deze klant">
            <Icon name="whatsapp" size={15} /> WhatsApp
          </button>
        )}
        {item.email ? (
          <a href={herinneringMailto(item)} className="vd-ok" onClick={() => geopend('mail')}>Mail</a>
        ) : (
          <button type="button" className="vd-ok" disabled title="Geen e-mailadres bij deze klant">Mail</button>
        )}
        <button type="button" className="vd-ok vd-ok-tekst" onClick={later} disabled={bezig} title="3 dagen verbergen">Later</button>
      </div>
    </li>
  )
}

export default function OpvolgenLijst({ items, toonBedrag, meer }: { items: OpvolgItem[]; toonBedrag: boolean; meer: number }) {
  const [verborgen, setVerborgen] = useState<Set<string>>(new Set())
  const [open, setOpen] = useState(false)
  const zichtbaar = items.filter(i => !verborgen.has(i.sleutel))
  if (zichtbaar.length === 0) {
    return <p className="vd-leeg"><Icon name="check-circle" size={18} /> Niemand om op te volgen.</p>
  }
  const verstopt = Math.max(0, zichtbaar.length - 2)
  return (
    <>
      <ul className={`vd-lijst vd-opvolg-lijst${open ? ' open' : ''}`}>
        {zichtbaar.map(i => (
          <Regel key={i.sleutel} item={i} toonBedrag={toonBedrag} onLater={x => setVerborgen(v => new Set(v).add(x.sleutel))} />
        ))}
      </ul>
      {verstopt > 0 && <button type="button" className="vd-nog" onClick={() => setOpen(true)}>Nog {verstopt} tonen</button>}
      {meer > 0 && <p className="vd-actie-uitleg" style={{ marginTop: 8 }}>…en nog {meer} (zie Facturen en Offertes).</p>}
    </>
  )
}
