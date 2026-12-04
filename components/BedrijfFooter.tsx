import { BEDRIJF_INFO, OPENBARE_PAGINAS, bedrijfAdres, bedrijfTelefoon, telefoonLink } from '@/lib/bedrijf'

/**
 * Wettelijke bedrijfsgegevens + links naar voorwaarden/privacy/terugbetaling/contact.
 * Staat op de loginpagina's, in het klantportaal, op de offertepagina en de openbare pagina's.
 * Server-component (leest BEDRIJF_ADRES / BEDRIJF_TELEFOON uit env).
 */
export default function BedrijfFooter({ tint = 'licht', style }: { tint?: 'licht' | 'donker'; style?: React.CSSProperties }) {
  const adres = bedrijfAdres()
  const tel = bedrijfTelefoon()
  const kleur = tint === 'donker' ? 'rgba(226,232,240,.75)' : '#64748b'
  const linkKleur = tint === 'donker' ? '#e2e8f0' : '#1d4fa3'
  const a: React.CSSProperties = { color: linkKleur, textDecoration: 'none' }
  const sep = <span aria-hidden="true" style={{ opacity: 0.5 }}> · </span>

  return (
    <footer
      className="bedrijf-footer"
      style={{ fontSize: 12.5, lineHeight: 1.7, color: kleur, textAlign: 'center', padding: '20px 16px', ...style }}
    >
      <div>
        <strong style={{ color: tint === 'donker' ? '#fff' : '#0d1b3e' }}>{BEDRIJF_INFO.naam}</strong>
        {adres && <>{sep}{adres}</>}
      </div>
      <div>
        KVK {BEDRIJF_INFO.kvk}{sep}BTW {BEDRIJF_INFO.btw}
      </div>
      <div>
        <a href={`mailto:${BEDRIJF_INFO.email}`} style={a}>{BEDRIJF_INFO.email}</a>
        {sep}
        <a href={telefoonLink(tel)} style={{ ...a, whiteSpace: 'nowrap' }}>{tel}</a>
      </div>
      <nav aria-label="Juridische informatie" style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '4px 14px' }}>
        {OPENBARE_PAGINAS.map(p => (
          <a key={p.href} href={p.href} style={a}>{p.label}</a>
        ))}
      </nav>
    </footer>
  )
}
