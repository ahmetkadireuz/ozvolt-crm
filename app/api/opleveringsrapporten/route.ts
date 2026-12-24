import { NextRequest, NextResponse } from 'next/server'
import { requireSession } from '@/lib/session'
import { sql } from '@/lib/db'
import { ensureProjectbeheerTables } from '@/lib/projectbeheer'
import { leesJson, tekst, MAX_OMSCHRIJVING, ValidatieFout } from '@/lib/validatie'
import { itemLijst, valideer, verplichtId } from '@/lib/invoer'

// Alleen een png/jpeg/webp-afbeelding als data-URL (geen svg: dat kan script bevatten), max ~1,5 MB
const HANDTEKENING_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/
function veiligeHandtekening(sig: unknown): string | null {
  return typeof sig === 'string' && sig.length <= 1_500_000 && HANDTEKENING_RE.test(sig) ? sig : null
}

/** Foto's: [{ url, caption? }] met een eigen pad (/api/bestanden/…) of https-URL */
function leesFotos(v: unknown) {
  const fotos = itemLijst(v, { veld: "Foto's", maxItems: 200, maxTekst: 2000 })
  for (const f of fotos) {
    const url = typeof f.url === 'string' ? f.url : ''
    if (!(url.startsWith('https://') || (url.startsWith('/') && !url.startsWith('//')))) {
      throw new ValidatieFout("Foto's", "Foto's bevatten een ongeldige link")
    }
  }
  return fotos
}

export async function POST(req: NextRequest) {
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })

  // Ruimere limiet: twee handtekeningen als afbeelding + rapportinhoud
  const body = await leesJson(req, { maxBytes: 4_000_000 })
  if (!body.ok) return body.antwoord
  const { inhoud, handtekening_monteur, handtekening_klant } = body.data
  if (!body.data.klus_id || !body.data.klant_id) return NextResponse.json({ error: 'klus_id en klant_id vereist' }, { status: 400 })
  const v = valideer(() => ({
    klus_id: verplichtId(body.data.klus_id, 'Project'),
    klant_id: verplichtId(body.data.klant_id, 'Klant'),
    titel: tekst(body.data.titel, { veld: 'Titel', max: 200 }) || undefined,
    notities: tekst(body.data.notities, { veld: 'Notities', max: MAX_OMSCHRIJVING }),
    fotos: leesFotos(body.data.fotos),
    type: tekst(body.data.type, { veld: 'Type', max: 50 }) || undefined,
  }))
  if (!v.ok) return v.antwoord
  const { klus_id, klant_id, titel, notities, fotos, type } = v.data

  await ensureProjectbeheerTables()
  const rows = await sql`
    INSERT INTO opleveringsrapporten (klus_id, klant_id, titel, notities, fotos, type, inhoud, handtekening_monteur, handtekening_klant)
    VALUES (${klus_id}, ${klant_id}, ${titel ?? 'Opleveringsrapport'}, ${notities ?? ''}, ${JSON.stringify(fotos ?? [])},
            ${type ?? 'vrij'}, ${inhoud ? JSON.stringify(inhoud) : null},
            ${veiligeHandtekening(handtekening_monteur)}, ${veiligeHandtekening(handtekening_klant)})
    RETURNING id
  `
  return NextResponse.json({ id: rows[0].id })
}
