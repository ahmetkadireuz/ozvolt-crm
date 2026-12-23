import Icon, { type IconName } from '@/components/Icon'
import s from './ui.module.css'

export type MeldingSoort = 'info' | 'succes' | 'waarschuwing' | 'fout'

const STIJL: Record<MeldingSoort, { klasse: string; icoon: IconName; voorlezen: string }> = {
  info: { klasse: s.mInfo, icoon: 'info', voorlezen: 'Info' },
  succes: { klasse: s.mSucces, icoon: 'check-circle', voorlezen: 'Gelukt' },
  waarschuwing: { klasse: s.mWaarschuwing, icoon: 'alert-triangle', voorlezen: 'Let op' },
  fout: { klasse: s.mFout, icoon: 'alert-circle', voorlezen: 'Fout' },
}

/**
 * Melding — info, succes, waarschuwing of fout. Icoon + tekst + kleur (nooit alleen kleur).
 * Fout wordt direct voorgelezen (role="alert"), de rest beleefd (role="status").
 * Met `onSluit` (alleen in client-componenten) verschijnt een sluitknop.
 */
export default function Melding({ soort = 'info', titel, children, onSluit, className, style }: {
  soort?: MeldingSoort
  titel?: React.ReactNode
  children?: React.ReactNode
  onSluit?: () => void
  className?: string
  style?: React.CSSProperties
}) {
  const st = STIJL[soort]
  return (
    <div role={soort === 'fout' ? 'alert' : 'status'} className={[s.melding, st.klasse, className ?? ''].join(' ').trim()} style={style}>
      <Icon name={st.icoon} size={18} />
      <div className={s.meldingTekst}>
        <span className={s.srOnly}>{st.voorlezen}: </span>
        {titel && <span className={s.meldingTitel}>{titel}{children ? ' ' : ''}</span>}
        {children}
      </div>
      {onSluit && (
        <button type="button" className={s.meldingSluit} onClick={onSluit} aria-label="Melding sluiten">
          <Icon name="x" size={16} />
        </button>
      )}
    </div>
  )
}
