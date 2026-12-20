import Link from 'next/link'

export default function KlantNietGevonden() {
  return (
    <div style={{ textAlign: 'center', paddingTop: 64 }}>
      <h1 style={{ color: '#0d1b3e' }}>Pagina niet gevonden</h1>
      <p style={{ color: '#64748b', maxWidth: 400, margin: '12px auto 0' }}>
        Deze pagina bestaat niet (meer). Ga terug naar uw overzicht.
      </p>
      <Link href="/klant/dashboard" style={{
        display: 'inline-block', marginTop: 24, background: '#0d1b3e', color: '#fff',
        padding: '10px 24px', borderRadius: 8, textDecoration: 'none', fontSize: 14, fontWeight: 600,
      }}>
        Naar mijn overzicht
      </Link>
    </div>
  )
}
