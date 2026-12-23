'use client'

import { useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Icon from '@/components/Icon'
import { bedragFout } from '@/components/BedragInput'
import UitgangspuntenOptiesEditor from '@/components/UitgangspuntenOptiesEditor'
import WerkafsprakenEditor from '@/components/WerkafsprakenEditor'
import {
  BedragVeld, Invoer, Keuzelijst, Knop, Lijst, Melding, StatusLabel, Tekstvak, Veld, Venster, type LijstKolom,
} from '@/components/ui'
import { bedragInvoerTekst, parseBedrag, rondCenten } from '@/lib/bedrag'
import { formatEuro } from '@/lib/utils'
import { vervangSoort, type UoItem } from '@/lib/uitgangspunten'
import type { Product } from '@/lib/producten-shared'
import {
  PAKKET_BLOKKEN, PAKKET_CATEGORIEEN, PAKKET_EENHEDEN, actueleBtw, actuelePrijs, pakketIndicatie, productNaamKort,
  regelMargePct, regelProblemen, type Pakket, type PakketBlok, type PakketProduct, type PakketRegel, type PakketWaItem,
} from '@/lib/pakketten-shared'
import s from './pakketten.module.css'

/* ---------- Concept (wat in de editor staat) ---------- */

type ConceptRegel = PakketRegel & { sleutel: number; prijsTekst: string; aantalTekst: string }
type Concept = {
  naam: string; omschrijving: string; categorie: string; actief: boolean; blok: PakketBlok | ''
  regels: ConceptRegel[]; uo_items: UoItem[]; wa_items: PakketWaItem[]
}

let volgnummer = 0
const nieuweSleutel = () => ++volgnummer
const getalTekst = (n: number) => String(n).replace('.', ',')

function naarConceptRegel(r: PakketRegel): ConceptRegel {
  return { ...r, sleutel: nieuweSleutel(), prijsTekst: bedragInvoerTekst(r.prijs), aantalTekst: getalTekst(r.aantal) }
}

function naarConcept(p: Pakket | null): Concept {
  if (!p) return { naam: '', omschrijving: '', categorie: 'overig', actief: true, blok: '', regels: [], uo_items: [], wa_items: [] }
  return {
    naam: p.naam, omschrijving: p.omschrijving, categorie: p.categorie, actief: p.actief, blok: p.blok ?? '',
    regels: p.regels.map(naarConceptRegel), uo_items: p.uo_items.map(i => ({ ...i })), wa_items: p.wa_items.map(i => ({ ...i })),
  }
}

const leesAantal = (t: string): number | null => {
  const n = Number(t.trim().replace(',', '.'))
  return t.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : null
}

const productUitLijst = (p: Product): PakketProduct => ({
  id: p.id, naam: productNaamKort(p), omschrijving: p.omschrijving, categorie: p.categorie,
  verkoopprijs_ex: p.verkoopprijs_ex, btw_pct: p.btw_pct, actief: p.actief,
  ...('inkoopprijs_ex' in p ? { inkoopprijs_ex: p.inkoopprijs_ex ?? null } : {}),
})

const pct = (n: number | null) => (n === null ? '—' : `${getalTekst(n)}%`)
const categorieLabel = (c: string) => PAKKET_CATEGORIEEN.find(x => x.waarde === c)?.label ?? c

/** Korte melding van wat er mis is in een pakket (voor de lijst). */
function pakketWaarschuwing(p: Pakket): string | null {
  const ind = pakketIndicatie(p.regels)
  const delen = [
    ind.zonderPrijs ? `${ind.zonderPrijs} zonder prijs` : null,
    ind.inactief ? `${ind.inactief} inactief product` : null,
  ].filter(Boolean)
  return delen.length ? delen.join(' · ') : null
}

export default function PakkettenClient({ pakketten, producten }: { pakketten: Pakket[]; producten: Product[] }) {
  const router = useRouter()
  const [lijst, setLijst] = useState<Pakket[]>(pakketten)
  const [toonInactief, setToonInactief] = useState(true)
  const [bewerkId, setBewerkId] = useState<number | 'nieuw' | null>(null)
  const [concept, setConcept] = useState<Concept>(naarConcept(null))
  const [editorVersie, setEditorVersie] = useState(0)
  const [fout, setFout] = useState<string | null>(null)
  const [melding, setMelding] = useState<string | null>(null)
  const [bezig, setBezig] = useState(false)
  const [verwijderen, setVerwijderen] = useState<Pakket | null>(null)
  const [kiezerOpen, setKiezerOpen] = useState(false)
  const [zoek, setZoek] = useState('')
  const kopRef = useRef<HTMLHeadingElement>(null)

  const zichtbaar = lijst.filter(p => toonInactief || p.actief)

  function open(p: Pakket | null) {
    setConcept(naarConcept(p))
    setBewerkId(p ? p.id : 'nieuw')
    setEditorVersie(v => v + 1)
    setFout(null); setMelding(null)
    requestAnimationFrame(() => { window.scrollTo({ top: 0 }); kopRef.current?.focus() })
  }

  function sluit() {
    setBewerkId(null)
    setFout(null)
  }

  const zet = (patch: Partial<Concept>) => setConcept(c => ({ ...c, ...patch }))
  const zetRegel = (i: number, patch: Partial<ConceptRegel>) =>
    setConcept(c => ({ ...c, regels: c.regels.map((r, j) => (j === i ? { ...r, ...patch } : r)) }))

  function verplaats(i: number, richting: -1 | 1) {
    setConcept(c => {
      const doel = i + richting
      if (doel < 0 || doel >= c.regels.length) return c
      const regels = [...c.regels]
      ;[regels[i], regels[doel]] = [regels[doel], regels[i]]
      return { ...c, regels }
    })
  }

  function vrijeRegel() {
    setConcept(c => ({ ...c, regels: [...c.regels, naarConceptRegel({ product_id: null, omschrijving: '', beschrijving: '', aantal: 1, prijs: null, btw: 21, aantal_vragen: false, eenheid: null })] }))
  }

  function kiesProduct(p: Product) {
    setConcept(c => ({ ...c, regels: [...c.regels, naarConceptRegel({
      product_id: p.id, omschrijving: '', beschrijving: '', aantal: 1, prijs: null, btw: p.btw_pct ?? 21,
      aantal_vragen: false, eenheid: null, product: productUitLijst(p),
    })] }))
    setKiezerOpen(false); setZoek('')
  }

  // Regels zoals ze opgeslagen worden (getallen uit de tekstvelden)
  const regelsNu: PakketRegel[] = concept.regels.map(r => ({
    ...r,
    aantal: leesAantal(r.aantalTekst) ?? 0,
    prijs: r.product_id ? null : (() => { const n = bedragFout(r.prijsTekst, { naam: 'Prijs' }) ? null : parseBedrag(r.prijsTekst); return n === null ? null : rondCenten(n) })(),
  }))
  const indicatie = pakketIndicatie(regelsNu)
  const toonMarge = regelsNu.some(r => r.product && 'inkoopprijs_ex' in r.product)

  const invoerFout = (() => {
    if (!concept.naam.trim()) return 'Geef het pakket een naam'
    for (const [i, r] of concept.regels.entries()) {
      if (!r.product_id && !r.omschrijving.trim()) return `Regel ${i + 1}: vul een omschrijving in of kies een product`
      if (leesAantal(r.aantalTekst) === null) return `Regel ${i + 1}: aantal is geen geldig getal`
      if (!r.product_id) { const f = bedragFout(r.prijsTekst, { naam: 'Prijs' }); if (f) return `Regel ${i + 1}: ${f}` }
    }
    return null
  })()

  async function opslaan() {
    if (invoerFout) { setFout(invoerFout); return }
    setBezig(true); setFout(null)
    const body = {
      naam: concept.naam, omschrijving: concept.omschrijving, categorie: concept.categorie, actief: concept.actief,
      blok: concept.blok || null, uo_items: concept.uo_items, wa_items: concept.wa_items,
      regels: regelsNu.map(({ product: _p, ...r }) => r),
    }
    const res = await fetch(bewerkId === 'nieuw' ? '/api/pakketten' : `/api/pakketten/${bewerkId}`, {
      method: bewerkId === 'nieuw' ? 'POST' : 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => null)
    const data = await res?.json().catch(() => ({}))
    setBezig(false)
    if (!res?.ok || !data?.pakket) { setFout(data?.error ?? 'Opslaan mislukt'); return }
    const p: Pakket = data.pakket
    setLijst(l => (l.some(x => x.id === p.id) ? l.map(x => (x.id === p.id ? p : x)) : [...l, p]))
    setMelding(`Pakket '${p.naam}' opgeslagen.`)
    setBewerkId(null)
    router.refresh()
  }

  async function wisselActief(p: Pakket) {
    const res = await fetch(`/api/pakketten/${p.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actief: !p.actief }),
    }).catch(() => null)
    const data = await res?.json().catch(() => ({}))
    if (!res?.ok || !data?.pakket) { setMelding(null); setFout(data?.error ?? 'Wijzigen mislukt'); return }
    setLijst(l => l.map(x => (x.id === p.id ? data.pakket : x)))
    setMelding(`Pakket '${p.naam}' ${p.actief ? 'gedeactiveerd' : 'geactiveerd'}.`)
  }

  async function dupliceer(p: Pakket) {
    const res = await fetch(`/api/pakketten/${p.id}/dupliceren`, { method: 'POST' }).catch(() => null)
    const data = await res?.json().catch(() => ({}))
    if (!res?.ok || !data?.pakket) { setFout(data?.error ?? 'Dupliceren mislukt'); return }
    setLijst(l => [...l, data.pakket])
    open(data.pakket)
  }

  async function bevestigVerwijderen() {
    if (!verwijderen) return
    setBezig(true)
    const res = await fetch(`/api/pakketten/${verwijderen.id}`, { method: 'DELETE' }).catch(() => null)
    setBezig(false)
    if (!res?.ok) { setFout('Verwijderen mislukt'); setVerwijderen(null); return }
    setLijst(l => l.filter(x => x.id !== verwijderen.id))
    setMelding(`Pakket '${verwijderen.naam}' verwijderd.`)
    if (bewerkId === verwijderen.id) setBewerkId(null)
    setVerwijderen(null)
  }

  const zoekterm = zoek.trim().toLowerCase()
  const productKeuzes = useMemo(() => producten.filter(p => p.actief &&
    (!zoekterm || [p.merk, p.model, p.variant, p.omschrijving, p.categorie].some(v => (v ?? '').toLowerCase().includes(zoekterm)))),
  [producten, zoekterm])

  const verwijderVenster = (
    <Venster
      open={!!verwijderen}
      onSluit={() => setVerwijderen(null)}
      titel="Pakket verwijderen?"
      voet={<>
        <Knop soort="rustig" onClick={() => setVerwijderen(null)}>Annuleren</Knop>
        <Knop soort="gevaar" onClick={bevestigVerwijderen} bezig={bezig} bezigTekst="Verwijderen…">Verwijderen</Knop>
      </>}
    >
      <p className={s.tekst}>
        <strong>{verwijderen?.naam}</strong> wordt verwijderd. Offertes waarin dit pakket al is ingevoegd blijven ongewijzigd.
      </p>
      <p className={s.gedempt}>Liever bewaren voor later? Zet het pakket dan op inactief.</p>
    </Venster>
  )

  /* ---------- Editor ---------- */
  if (bewerkId !== null) {
    const huidig = typeof bewerkId === 'number' ? lijst.find(p => p.id === bewerkId) ?? null : null
    const kolommen: LijstKolom<ConceptRegel>[] = [
      {
        sleutel: 'oms', kop: 'Omschrijving', mobielLabel: false,
        cel: (r, i) => {
          const problemen = regelProblemen(regelsNu[i])
          return (
            <div className={s.omsCel}>
              <Invoer
                aria-label={`Omschrijving regel ${i + 1}`}
                placeholder={r.product ? ((r.product.omschrijving ?? '').trim() || r.product.naam) : 'Bijv. Montage en inregelen'}
                value={r.omschrijving}
                onChange={e => zetRegel(i, { omschrijving: e.target.value })}
                className={s.omsInvoer}
              />
              <Tekstvak
                aria-label={`Toelichting regel ${i + 1}`}
                placeholder="Toelichting voor de klant (optioneel)"
                rows={1}
                value={r.beschrijving}
                onChange={e => zetRegel(i, { beschrijving: e.target.value })}
                className={s.toelichting}
              />
              <div className={s.meta}>
                {r.product_id != null
                  ? <StatusLabel toon="accent" klein title={r.product?.naam}>product{r.product ? `: ${r.product.naam}` : ''}</StatusLabel>
                  : <StatusLabel klein>vrije regel</StatusLabel>}
                {r.product && !r.omschrijving.trim() && <span>tekst uit het product</span>}
              </div>
              {problemen.length > 0 && (
                <Melding soort="waarschuwing" className={s.regelMelding}>
                  {problemen.includes('product is inactief') && 'Product is inactief. '}
                  {problemen.includes('product bestaat niet meer') && 'Product bestaat niet meer. '}
                  {problemen.includes('geen prijs') && (r.product_id ? 'Product heeft geen verkoopprijs: vul die in bij Producten.' : 'Nog geen prijs: vul hem hier in, of later in de offerte.')}
                </Melding>
              )}
            </div>
          )
        },
      },
      {
        sleutel: 'aantal', kop: 'Aantal', breedte: '136px', mobiel: 'half',
        cel: (r, i) => (
          <div className={s.aantalCel}>
            <Invoer
              aria-label={`Aantal regel ${i + 1}`}
              inputMode="decimal"
              value={r.aantalTekst}
              onChange={e => zetRegel(i, { aantalTekst: e.target.value })}
              onFocus={e => e.target.select()}
              className={s.getal}
              aria-invalid={leesAantal(r.aantalTekst) === null}
            />
            <label className={s.vink}>
              <input type="checkbox" checked={r.aantal_vragen}
                onChange={e => zetRegel(i, { aantal_vragen: e.target.checked, eenheid: e.target.checked ? (r.eenheid ?? 'st') : r.eenheid })} />
              <span>aantal vragen</span>
            </label>
            {r.aantal_vragen && (
              <Keuzelijst aria-label={`Eenheid regel ${i + 1}`} value={r.eenheid ?? 'st'} onChange={e => zetRegel(i, { eenheid: e.target.value })} className={s.eenheid}>
                {PAKKET_EENHEDEN.map(e => <option key={e.waarde} value={e.waarde}>{e.label}</option>)}
              </Keuzelijst>
            )}
          </div>
        ),
      },
      {
        sleutel: 'prijs', kop: 'Prijs ex btw', uitlijning: 'rechts', breedte: '150px', mobiel: 'half',
        cel: (r, i) => r.product_id != null ? (
          <div className={s.actueel}>
            <span className={`bedrag ${actuelePrijs(regelsNu[i]) === null ? s.ontbreekt : ''}`}>
              {actuelePrijs(regelsNu[i]) === null ? 'geen prijs' : formatEuro(actuelePrijs(regelsNu[i])!)}
            </span>
            <span className={s.gedempt}>actueel uit Producten</span>
          </div>
        ) : (
          <BedragVeld label="Prijs ex btw" verborgenLabel naam="Prijs" waarde={r.prijsTekst} placeholder="Invullen"
            onWijzig={t => zetRegel(i, { prijsTekst: t })} className={s.prijsVeld} />
        ),
      },
      {
        sleutel: 'btw', kop: 'Btw', breedte: '96px', mobiel: 'half',
        cel: (r, i) => r.product_id != null
          ? <span className={s.celTekst}>{actueleBtw(regelsNu[i])}%</span>
          : (
            <Keuzelijst aria-label={`Btw regel ${i + 1}`} value={r.btw} onChange={e => zetRegel(i, { btw: Number(e.target.value) })}>
              <option value={0}>0%</option><option value={9}>9%</option><option value={21}>21%</option>
            </Keuzelijst>
          ),
      },
      {
        sleutel: 'totaal', kop: 'Indicatie', uitlijning: 'rechts', breedte: '110px', mobiel: 'half',
        cel: (_r, i) => <span className={`${s.celTekst} bedrag`}>{formatEuro(regelsNu[i].aantal * Number(actuelePrijs(regelsNu[i]) ?? 0))}</span>,
      },
      ...(toonMarge ? [{
        sleutel: 'marge', kop: 'Marge', uitlijning: 'rechts', breedte: '72px', mobiel: 'half',
        cel: (_r: ConceptRegel, i: number) => {
          const m = regelMargePct(regelsNu[i])
          return <span className={`${s.celTekst} ${m === null ? s.gedempt : m >= 0 ? s.plus : s.min}`}>{pct(m)}</span>
        },
      } satisfies LijstKolom<ConceptRegel>] : []),
      {
        sleutel: 'acties', kop: <span className={s.srOnly}>Volgorde en verwijderen</span>, breedte: '148px', uitlijning: 'rechts', mobielLabel: false,
        cel: (_r, i) => (
          <div className={s.regelKnoppen}>
            <button type="button" className={s.ikoonKnop} onClick={() => verplaats(i, -1)} disabled={i === 0} aria-label={`Regel ${i + 1} omhoog`}>↑</button>
            <button type="button" className={s.ikoonKnop} onClick={() => verplaats(i, 1)} disabled={i === concept.regels.length - 1} aria-label={`Regel ${i + 1} omlaag`}>↓</button>
            <button type="button" className={`${s.ikoonKnop} ${s.weg}`} onClick={() => setConcept(c => ({ ...c, regels: c.regels.filter((_, j) => j !== i) }))} aria-label={`Regel ${i + 1} verwijderen`}>
              <Icon name="trash" size={18} />
            </button>
          </div>
        ),
      },
    ]

    return (
      <div className={s.pagina}>
        <header className={s.kop}>
          <div>
            <button type="button" className={s.terug} onClick={sluit}><Icon name="arrow-left" size={14} /> Alle pakketten</button>
            <h1 className={s.titel} ref={kopRef} tabIndex={-1}>{bewerkId === 'nieuw' ? 'Nieuw pakket' : concept.naam || 'Pakket'}</h1>
            {huidig?.seed_sleutel && <p className={s.gedempt}>Startpakket: kijk de regels, prijzen en teksten na.</p>}
          </div>
          <div className={s.kopKnoppen}>
            {huidig && <Knop soort="rustig" onClick={() => dupliceer(huidig)} icoon={<Icon name="copy" size={16} />}>Dupliceren</Knop>}
            {huidig && <Knop soort="gevaar" onClick={() => setVerwijderen(huidig)} icoon={<Icon name="trash" size={16} />}>Verwijderen</Knop>}
          </div>
        </header>

        {fout && <Melding soort="fout" onSluit={() => setFout(null)}>{fout}</Melding>}

        <section className={s.kaart} aria-labelledby="kop-gegevens">
          <h2 id="kop-gegevens" className={s.kaartKop}>Gegevens</h2>
          <div className={s.raster}>
            <Veld label="Naam"><Invoer value={concept.naam} onChange={e => zet({ naam: e.target.value })} placeholder="Bijv. Laadpaal 11 kW" /></Veld>
            <Veld label="Categorie">
              <Keuzelijst value={concept.categorie} onChange={e => zet({ categorie: e.target.value })}>
                {PAKKET_CATEGORIEEN.map(c => <option key={c.waarde} value={c.waarde}>{c.label}</option>)}
              </Keuzelijst>
            </Veld>
            <Veld label="Blok in de offerte" hulp={concept.blok === 'laadpaal'
              ? 'De laadpaal-omslag verschijnt vanzelf als er een laadpaalproduct met foto in de regels staat.'
              : concept.blok === 'thuisbatterij' ? 'Zet het blok Thuisbatterij aan met de batterijstandaard, als het nog leeg is.' : undefined}>
              <Keuzelijst value={concept.blok} onChange={e => zet({ blok: e.target.value as PakketBlok | '' })}>
                {PAKKET_BLOKKEN.map(b => <option key={b.waarde} value={b.waarde}>{b.label}</option>)}
              </Keuzelijst>
            </Veld>
            <Veld label="Omschrijving" hulp="Alleen voor jou, zodat je het juiste pakket kiest." className={s.breed}>
              <Tekstvak rows={2} value={concept.omschrijving} onChange={e => zet({ omschrijving: e.target.value })} />
            </Veld>
            <label className={s.vink}>
              <input type="checkbox" checked={concept.actief} onChange={e => zet({ actief: e.target.checked })} />
              <span>Actief (te kiezen bij &ldquo;Uit pakket…&rdquo;)</span>
            </label>
          </div>
        </section>

        <section className={s.kaart} aria-labelledby="kop-regels">
          <div className={s.kaartKopRij}>
            <h2 id="kop-regels" className={s.kaartKop}>Regels</h2>
            <div className={s.kopKnoppen}>
              <Knop soort="rustig" onClick={vrijeRegel} icoon={<Icon name="plus" size={16} />}>Regel</Knop>
              <Knop soort="rustig" onClick={() => setKiezerOpen(true)} aria-haspopup="dialog" icoon={<Icon name="plus" size={16} />}>Product</Knop>
            </div>
          </div>
          <p className={s.kaartUitleg}>
            Een productregel neemt bij invoegen de actuele verkoopprijs en btw uit Producten &amp; prijzen. Een vrije regel (arbeid, voorrijden) heeft hier een eigen prijs.
            Met &ldquo;aantal vragen&rdquo; vul je het aantal in bij het invoegen.
          </p>
          <Lijst
            label="Regels van het pakket"
            items={concept.regels}
            kolommen={kolommen}
            rijSleutel={r => r.sleutel}
            leeg="Nog geen regels. Voeg een product of een vrije regel toe."
          />
          <div className={s.totaal} aria-live="polite">
            <div className={s.totaalRij}>
              <span>Indicatie verkoop ex btw</span>
              <strong className="bedrag">{formatEuro(indicatie.verkoop)}</strong>
            </div>
            {indicatie.marge !== null && (
              <div className={s.totaalRij}>
                <span>Marge productregels <span className={s.gedempt}>(alleen voor jou)</span></span>
                <strong className={`bedrag ${indicatie.marge >= 0 ? s.plus : s.min}`}>{formatEuro(indicatie.marge)} ({pct(indicatie.margePct)})</strong>
              </div>
            )}
            <p className={s.gedempt}>Met de prijzen van nu en de standaardaantallen. Bij invoegen gelden de prijzen van dat moment.</p>
          </div>
          {(indicatie.zonderPrijs > 0 || indicatie.inactief > 0) && (
            <Melding soort="waarschuwing">
              {indicatie.zonderPrijs > 0 && <>{indicatie.zonderPrijs} {indicatie.zonderPrijs === 1 ? 'regel heeft' : 'regels hebben'} nog geen prijs. </>}
              {indicatie.inactief > 0 && <>{indicatie.inactief} {indicatie.inactief === 1 ? 'regel verwijst' : 'regels verwijzen'} naar een inactief of verwijderd product.</>}
            </Melding>
          )}
        </section>

        <section className={s.kaart} aria-labelledby="kop-uitgangspunten">
          <h2 id="kop-uitgangspunten" className={s.kaartKop}>Uitgangspunten</h2>
          <p className={s.kaartUitleg}>Waar de prijs van uitgaat. Bij invoegen worden ze toegevoegd; wat al in de offerte staat, wordt overgeslagen.</p>
          <UitgangspuntenOptiesEditor
            key={`up-${editorVersie}`}
            soort="uitgangspunt"
            initialItems={concept.uo_items.filter(i => i.soort !== 'optie')}
            btwPct={21}
            onChange={l => setConcept(c => ({ ...c, uo_items: vervangSoort(c.uo_items, 'uitgangspunt', l) }))}
          />
        </section>

        <section className={s.kaart} aria-labelledby="kop-opties">
          <h2 id="kop-opties" className={s.kaartKop}>Opties voor de klant</h2>
          <p className={s.kaartUitleg}>Opties tellen niet mee in het totaal.</p>
          <UitgangspuntenOptiesEditor
            key={`op-${editorVersie}`}
            soort="optie"
            initialItems={concept.uo_items.filter(i => i.soort === 'optie')}
            btwPct={21}
            onChange={l => setConcept(c => ({ ...c, uo_items: vervangSoort(c.uo_items, 'optie', l) }))}
          />
        </section>

        <section className={s.kaart} aria-labelledby="kop-afspraken">
          <h2 id="kop-afspraken" className={s.kaartKop}>Werkafspraken</h2>
          <p className={s.kaartUitleg}>Wat doet Ozvolt, wat doet de klant?</p>
          <WerkafsprakenEditor
            key={`wa-${editorVersie}`}
            initialItems={concept.wa_items}
            offerteId={0}
            showBijlagen={false}
            onChange={items => setConcept(c => ({ ...c, wa_items: items }))}
          />
        </section>

        <div className={s.onderbalk}>
          <Knop soort="rustig" onClick={sluit}>Annuleren</Knop>
          <Knop soort="primair" onClick={opslaan} bezig={bezig} bezigTekst="Opslaan…">Pakket opslaan</Knop>
        </div>

        <Venster open={kiezerOpen} onSluit={() => { setKiezerOpen(false); setZoek('') }} titel="Product toevoegen">
          <Invoer type="search" aria-label="Zoek een product" placeholder="Zoek op merk, model of categorie" value={zoek}
            onChange={e => setZoek(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.preventDefault() }} />
          <div className={s.kiezerLijst}>
            {productKeuzes.length === 0 && <p className={s.gedempt}>Geen actieve producten gevonden.</p>}
            {productKeuzes.map(p => (
              <button key={p.id} type="button" className={s.product} onClick={() => kiesProduct(p)}>
                <span>
                  <span className={s.productNaam}>{productNaamKort(p)}</span>
                  <span className={s.gedempt}>{p.categorie}</span>
                </span>
                <span className={`bedrag ${p.verkoopprijs_ex === null ? s.ontbreekt : ''}`}>
                  {p.verkoopprijs_ex === null ? 'geen prijs' : formatEuro(p.verkoopprijs_ex)}
                </span>
              </button>
            ))}
          </div>
        </Venster>
        {verwijderVenster}
      </div>
    )
  }

  /* ---------- Lijst ---------- */
  const lijstKolommen: LijstKolom<Pakket>[] = [
    {
      sleutel: 'naam', kop: 'Pakket', mobielLabel: false,
      cel: p => {
        const w = pakketWaarschuwing(p)
        return (
          <div className={s.naamCel}>
            <button type="button" className={s.naamKnop} onClick={() => open(p)}>{p.naam}</button>
            <span className={s.labels}>
              {!p.actief && <StatusLabel klein>inactief</StatusLabel>}
              {p.blok && <StatusLabel toon="accent" klein>blok {p.blok}</StatusLabel>}
              {w && <StatusLabel toon="oranje" klein>{w}</StatusLabel>}
            </span>
            {p.omschrijving && <span className={s.gedempt}>{p.omschrijving}</span>}
          </div>
        )
      },
    },
    { sleutel: 'cat', kop: 'Categorie', breedte: '120px', mobiel: 'half', cel: p => categorieLabel(p.categorie) },
    {
      sleutel: 'inhoud', kop: 'Inhoud', breedte: '130px', mobiel: 'half',
      cel: p => {
        const up = p.uo_items.filter(i => i.soort !== 'optie').length
        return <span>{p.regels.length} regels{up ? `, ${up} uitg.` : ''}</span>
      },
    },
    {
      sleutel: 'verkoop', kop: 'Indicatie ex btw', uitlijning: 'rechts', breedte: '140px', mobiel: 'half',
      cel: p => <span className="bedrag">{formatEuro(pakketIndicatie(p.regels).verkoop)}</span>,
    },
    {
      sleutel: 'marge', kop: 'Marge', uitlijning: 'rechts', breedte: '80px', mobiel: 'half',
      cel: p => { const m = pakketIndicatie(p.regels).margePct; return <span className={m === null ? s.gedempt : m >= 0 ? s.plus : s.min}>{pct(m)}</span> },
    },
    {
      sleutel: 'acties', kop: <span className={s.srOnly}>Acties</span>, breedte: '290px', uitlijning: 'rechts', mobiel: 'verborgen',
      cel: p => (
        <div className={s.regelKnoppen}>
          <button type="button" className={s.ikoonKnop} onClick={() => open(p)} aria-label={`${p.naam} bewerken`} title="Bewerken"><Icon name="edit" size={18} /></button>
          <button type="button" className={s.ikoonKnop} onClick={() => dupliceer(p)} aria-label={`${p.naam} dupliceren`} title="Dupliceren"><Icon name="copy" size={18} /></button>
          <Knop soort="tekst" onClick={() => wisselActief(p)} aria-label={`${p.naam} ${p.actief ? 'deactiveren' : 'activeren'}`}>
            {p.actief ? 'Deactiveren' : 'Activeren'}
          </Knop>
          <button type="button" className={`${s.ikoonKnop} ${s.weg}`} onClick={() => setVerwijderen(p)} aria-label={`${p.naam} verwijderen`} title="Verwijderen"><Icon name="trash" size={18} /></button>
        </div>
      ),
    },
  ]

  return (
    <div className={s.pagina}>
      <header className={s.kop}>
        <div>
          <h1 className={s.titel}>Offertepakketten</h1>
          <p className={s.gedempt}>Met een pakket zet je in één klik regels, uitgangspunten, opties en werkafspraken in een offerte. Marge ziet alleen jij.</p>
        </div>
        <div className={s.kopKnoppen}>
          <Knop soort="primair" onClick={() => open(null)} icoon={<Icon name="plus" size={16} />}>Pakket</Knop>
        </div>
      </header>

      {melding && <Melding soort="succes" onSluit={() => setMelding(null)}>{melding}</Melding>}
      {fout && <Melding soort="fout" onSluit={() => setFout(null)}>{fout}</Melding>}

      <section className={s.kaart}>
        <label className={s.vink}>
          <input type="checkbox" checked={toonInactief} onChange={e => setToonInactief(e.target.checked)} />
          <span>Inactieve pakketten tonen</span>
        </label>
        <Lijst
          label="Offertepakketten"
          items={zichtbaar}
          kolommen={lijstKolommen}
          rijSleutel={p => p.id}
          rijKlasse={p => (p.actief ? undefined : s.inactief)}
          leeg="Nog geen pakketten. Maak er een met de knop Pakket."
          mobielVoet={p => (
            <div className={s.kaartVoet}>
              <Knop soort="primair" onClick={() => open(p)} icoon={<Icon name="edit" size={16} />}>Bewerken</Knop>
              <Knop soort="rustig" onClick={() => dupliceer(p)}>Dupliceren</Knop>
              <Knop soort="rustig" onClick={() => wisselActief(p)}>{p.actief ? 'Deactiveren' : 'Activeren'}</Knop>
              <Knop soort="gevaar" onClick={() => setVerwijderen(p)}>Verwijderen</Knop>
            </div>
          )}
        />
      </section>
      {verwijderVenster}
    </div>
  )
}
