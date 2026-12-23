import s from './ui.module.css'

/**
 * SegmentKeuze — gesegmenteerde keuze (bv. betaalplan "In één keer" / "50/50").
 * Echte radioknoppen: pijltjestoetsen werken vanzelf en het werkt ook in een gewoon <form> (met `name`).
 * Gecontroleerd met `waarde` + `onKies`, of ongecontroleerd met `standaard`.
 */
export default function SegmentKeuze<T extends string>({ label, name, opties, waarde, standaard, onKies, disabled, verborgenLabel = false, labelKlasse, hoog = false }: {
  label: React.ReactNode
  name: string
  opties: { waarde: T; label: React.ReactNode; disabled?: boolean }[]
  waarde?: T
  standaard?: T
  onKies?: (waarde: T) => void
  disabled?: boolean
  verborgenLabel?: boolean
  labelKlasse?: string
  /** Knoppen van minstens 44 px hoog (snel tikken op de telefoon, bv. de schouwing) */
  hoog?: boolean
}) {
  return (
    <fieldset className={s.segment} disabled={disabled}>
      <legend className={verborgenLabel ? s.srOnly : (labelKlasse ?? s.label)} style={verborgenLabel ? undefined : { marginBottom: 6, padding: 0 }}>{label}</legend>
      <div className={hoog ? `${s.segmentRij} ${s.segmentHoog}` : s.segmentRij} style={{ ['--seg-kol' as string]: opties.length }}>
        {opties.map(o => (
          <label key={o.waarde} className={s.segmentOptie}>
            <input
              type="radio"
              name={name}
              value={o.waarde}
              disabled={o.disabled}
              {...(waarde !== undefined
                ? { checked: waarde === o.waarde, onChange: () => onKies?.(o.waarde) }
                : { defaultChecked: standaard === o.waarde })}
            />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
