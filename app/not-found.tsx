import Link from 'next/link'
import { headers } from 'next/headers'
import { isKaalPad } from '@/lib/kale-paden'

// Algemene 404. Voor "kale" paden (klantportaal, openbare links) geeft de root-layout geen
// <html>/<body> omdat die van de eigen layout komen — maar een 404 komt niet in die layout terecht.
// Dan zet deze pagina zelf het document neer, zodat er altijd precies één <html>/<body> is.
export default async function NietGevonden() {
  const h = await headers()
  const pathname = h.get('x-pathname') ?? h.get('x-invoke-path') ?? ''

  const inhoud = (
    <div style={{ textAlign: 'center', padding: '64px 16px', fontFamily: 'system-ui, sans-serif' }}>
      <h1 style={{ color: '#0d1b3e', margin: 0 }}>Pagina niet gevonden</h1>
      <p style={{ color: '#64748b', maxWidth: 420, margin: '12px auto 0' }}>Deze pagina bestaat niet (meer).</p>
      <Link href="/" style={{ display: 'inline-block', marginTop: 24, color: '#0d1b3e', fontWeight: 600 }}>Naar de startpagina</Link>
    </div>
  )

  if (!isKaalPad(pathname)) return inhoud
  return (
    <html lang="nl">
      <body style={{ margin: 0 }}>{inhoud}</body>
    </html>
  )
}
