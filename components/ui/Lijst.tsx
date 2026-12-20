import type { ReactNode } from 'react'
import s from './ui.module.css'

export type LijstKolom<T> = {
  sleutel: string
  /** Kolomkop (tabel) */
  kop: ReactNode
  cel: (item: T, index: number) => ReactNode
  uitlijning?: 'links' | 'rechts' | 'midden'
  /** Breedte op laptop, bv. "120px" */
  breedte?: string
  /** Op telefoon: hele breedte (standaard), halve breedte of niet tonen */
  mobiel?: 'vol' | 'half' | 'verborgen'
  /** Label boven de cel op een kaart (telefoon). Standaard de kop als die tekst is; `false` = geen label. */
  mobielLabel?: ReactNode | false
}

/**
 * Lijst — tabel op laptop, kaarten op telefoon (< 720 px). Zelfde gegevens, zelfde volgorde.
 *
 * Optioneel per kaart een `samenvatting` (telefoon): de kaart toont dan alleen die samenvatting
 * tot `isOpen` true is; open toont hij alle cellen plus `mobielVoet` (bv. Klaar / Verwijderen).
 */
export default function Lijst<T>({ items, kolommen, rijSleutel, label, leeg, samenvatting, isOpen, mobielVoet, rijKlasse }: {
  items: T[]
  kolommen: LijstKolom<T>[]
  rijSleutel: (item: T, index: number) => string | number
  /** Naam van de tabel voor schermlezers */
  label: string
  leeg?: ReactNode
  samenvatting?: (item: T, index: number) => ReactNode
  isOpen?: (item: T, index: number) => boolean
  mobielVoet?: (item: T, index: number) => ReactNode
  rijKlasse?: (item: T, index: number) => string | undefined
}) {
  if (items.length === 0 && leeg) return <div className={s.lijstLeeg}>{leeg}</div>
  const uitlijnKlasse = (k: LijstKolom<T>) => k.uitlijning === 'rechts' ? s.rechts : k.uitlijning === 'midden' ? s.midden : undefined

  return (
    <table className={s.lijst}>
      <caption className={s.srOnly}>{label}</caption>
      <thead>
        <tr>
          {samenvatting && <td className={s.samenvattingCel} aria-hidden="true" />}
          {kolommen.map(k => <th key={k.sleutel} scope="col" className={uitlijnKlasse(k)} style={k.breedte ? { width: k.breedte } : undefined}>{k.kop}</th>)}
          {mobielVoet && <td className={s.voetCel} aria-hidden="true" />}
        </tr>
      </thead>
      <tbody>
        {items.map((item, i) => {
          const open = samenvatting ? !!isOpen?.(item, i) : true
          return (
            <tr key={rijSleutel(item, i)} data-open={open ? 'true' : 'false'} className={rijKlasse?.(item, i)}>
              {samenvatting && <td className={s.samenvattingCel}>{samenvatting(item, i)}</td>}
              {kolommen.map(k => {
                const lbl = k.mobielLabel === false ? null : (k.mobielLabel ?? (typeof k.kop === 'string' ? k.kop : null))
                return (
                  <td key={k.sleutel} className={uitlijnKlasse(k)} data-mobiel={k.mobiel ?? 'vol'}>
                    {lbl && <span className={s.celLabel} aria-hidden="true">{lbl}</span>}
                    {k.cel(item, i)}
                  </td>
                )
              })}
              {mobielVoet && <td className={s.voetCel}>{mobielVoet(item, i)}</td>}
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
