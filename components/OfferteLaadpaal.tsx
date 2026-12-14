import { Hoofdstuk } from '@/components/OfferteDelen'
import { ProductFoto, Tabel, metEenheid, rijen } from '@/components/OfferteBatterij'
import { getal, fmtGetal, productNaam, type PubliekProduct } from '@/lib/thuisbatterij'
import { laadpaalNaam } from '@/lib/laadpaal'

// Laadpaal-offerte: kort hoofdstuk met de specificaties uit de datasheet. Opmaak (tabel, kerncijfers,
// productfoto) komt uit OD_BATTERIJ_CSS. Lege velden vallen weg, net als bij de thuisbatterij.

/** Ja/nee-velden netjes als "Ja"/"Nee"; andere tekst blijft zoals ingevuld. */
const janee = (v: string | undefined) => {
  if (!v) return null
  const s = v.trim().toLowerCase()
  if (s === 'ja' || s === 'j' || s === 'yes') return 'Ja'
  if (s === 'nee' || s === 'n' || s === 'no') return 'Nee'
  return v
}

/** Kerncijfer op de omslag: max. laadvermogen, bv. "22 kW". */
export function laadvermogen(p: PubliekProduct): string | null {
  return metEenheid(p.specs.laad_kw, 'kW')
}

export function HfdLaadpaal({ nr, p }: { nr: number; p: PubliekProduct }) {
  const s = p.specs
  const kw = getal(s.laad_kw)
  const cijfers = ([
    kw !== null && { k: 'Laadvermogen tot', v: fmtGetal(kw, 1), e: 'kW' },
    p.garantie_jaren !== null && { k: 'Fabrieksgarantie', v: fmtGetal(p.garantie_jaren, 0), e: 'jaar' },
  ].filter(Boolean) as { k: string; v: string; e: string }[])

  const specs = rijen([
    ['Model', productNaam(p)],
    s.laad_kw && ['Max. laadvermogen', metEenheid(s.laad_kw, 'kW')],
    s.laad_fasen && ['Fasen', s.laad_fasen],
    s.laad_aansluiting && ['Aansluiting', s.laad_aansluiting],
    s.mid_meter && ['MID-meter', janee(s.mid_meter)],
    s.rfid && ['RFID', janee(s.rfid)],
    s.connectiviteit && ['Connectiviteit', s.connectiviteit],
    s.bescherming && ['Beschermingsgraad', s.bescherming],
    p.garantie_jaren !== null && ['Garantie laadpaal', `${fmtGetal(p.garantie_jaren, 0)} jaar fabrieksgarantie`],
    ['Garantie installatie', '1 jaar op de uitgevoerde werkzaamheden'],
  ])

  return (
    <Hoofdstuk nr={nr} boven={`Uw laadpaal · ${laadpaalNaam(p)}`} titel="De cijfers," accent="uit de datasheet.">
      <div className="od-spec-kop">
        <ProductFoto p={p} />
        {cijfers.length > 0 && (
          <dl className="od-cijfers" style={{ ['--od-n' as any]: cijfers.length }}>
            {cijfers.map(c => <div className="od-cijfer" key={c.k}><dt className="od-mono">{c.k}</dt><dd>{c.v}<span>{c.e}</span></dd></div>)}
          </dl>
        )}
      </div>
      <div style={{ marginTop: 32 }}>
        <Tabel titel="Specificaties" rijen={specs} />
      </div>
      {p.datasheet_bron && <p className="od-bron">Bron: {p.datasheet_bron}. Specificaties kunnen per productversie verschillen.</p>}
    </Hoofdstuk>
  )
}
