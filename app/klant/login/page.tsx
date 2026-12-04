import Icon from '@/components/Icon'
import { BEDRIJF_INFO } from '@/lib/bedrijf'

export const metadata = { title: 'Inloggen' }

// Het klantportaal heeft geen wachtwoord: klanten openen het via hun persoonlijke link uit de e-mail
export default function KlantLogin() {
  return (
    <div style={{ textAlign: 'center', paddingTop: 48 }}>
      <Icon name="lock" size={44} strokeWidth={1.4} style={{ color: '#64748b' }} />
      <h1 style={{ color: '#0d1b3e', marginTop: 16, fontSize: 26 }}>Inloggen in het klantportaal</h1>
      <p style={{ color: '#475569', maxWidth: 460, margin: '12px auto 0', lineHeight: 1.6 }}>
        U opent uw klantportaal met de persoonlijke link die u van ons per e-mail heeft ontvangen
        (bij uw offerte of factuur). U hoeft geen wachtwoord te onthouden.
      </p>
      <p style={{ color: '#475569', maxWidth: 460, margin: '12px auto 0', lineHeight: 1.6 }}>
        Geen link meer of werkt hij niet? Stuur ons een e-mail, dan sturen we u een nieuwe.
      </p>
      <a href={`mailto:${BEDRIJF_INFO.email}?subject=${encodeURIComponent('Nieuwe link klantportaal')}`} style={{
        display: 'inline-block', marginTop: 24,
        background: '#0d1b3e', color: '#fff',
        padding: '10px 24px', borderRadius: 8,
        textDecoration: 'none', fontSize: 14, fontWeight: 600,
      }}>
        Nieuwe link aanvragen
      </a>
    </div>
  )
}
