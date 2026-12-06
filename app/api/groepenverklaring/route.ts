import { NextRequest, NextResponse } from 'next/server'
import { readFile } from 'fs/promises'
import path from 'path'
import { requireSession } from '@/lib/session'
import { leesKast } from '@/lib/groepenkast'
import { groepenverklaringHtml } from '@/lib/groepenverklaring-document'

// Logo inline in het document, zodat het gedownloade bestand ook zonder internet klopt.
async function logoSrc() {
  try {
    const buf = await readFile(path.join(process.cwd(), 'public', 'logo-wit.png'))
    return `data:image/png;base64,${buf.toString('base64')}`
  } catch {
    return 'https://portaal.ozvoltelektro.nl/logo-wit.png?v=3'
  }
}

export async function POST(req: NextRequest) {
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })

  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Ongeldige invoer' }, { status: 400 })

  const form = body.form && typeof body.form === 'object' ? body.form : {}
  const html = groepenverklaringHtml({
    form,
    kast: leesKast(body.kast),
    klantNaam: body.klantNaam,
    klusNaam: body.klusNaam,
    logoSrc: await logoSrc(),
  })

  // Alleen ASCII in de header: een naam met bijv. "Ö" laat de response anders mislukken
  const naam = (typeof body.klantNaam === 'string' ? body.klantNaam : '')
    .normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-') || 'document'

  return new NextResponse(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Disposition': `attachment; filename="groepenverklaring-${naam}.html"`,
    },
  })
}
