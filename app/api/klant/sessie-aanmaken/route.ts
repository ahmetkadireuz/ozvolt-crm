import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { vereisSchrijven } from '@/lib/autorisatie'
import { maakKlantSessie, veiligKlantPad } from '@/lib/klant-sessie'
import { leesJson, parseId } from '@/lib/validatie'

// Maakt een portaallink voor een klant (CRM-knop "Bekijk in klantportaal" / link sturen).
// Een klantsessie kan namens de klant tekenen en gegevens wijzigen, dus alleen voor schrijfrechten (geen meekijk).
export async function POST(req: NextRequest) {
  const a = await vereisSchrijven()
  if ('fout' in a) return a.fout

  const gelezen = await leesJson(req, { maxBytes: 10_000 })
  if (!gelezen.ok) return gelezen.antwoord
  const klantId = parseId(gelezen.data.klantId)
  if (!klantId) return NextResponse.json({ error: 'klantId vereist' }, { status: 400 })

  try {
    const bestaat = await sql`SELECT 1 FROM klanten WHERE id = ${klantId}`
    if (!bestaat[0]) return NextResponse.json({ error: 'Klant niet gevonden' }, { status: 404 })

    const token = await maakKlantSessie(klantId)
    const base = process.env.NEXT_PUBLIC_BASE_URL || 'https://portaal.ozvoltelektro.nl'
    const pad = veiligKlantPad(gelezen.data.naar)
    const link = `${base}/api/klant/login?token=${token}${pad ? `&naar=${encodeURIComponent(pad)}` : ''}`
    return NextResponse.json({ link })
  } catch (err) {
    console.error('[klant sessie-aanmaken]', err)
    return NextResponse.json({ error: 'Portaallink maken is mislukt' }, { status: 500 })
  }
}
