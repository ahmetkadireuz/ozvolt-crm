import { NextRequest, NextResponse } from 'next/server'
import { requireSession, heeftRol } from '@/lib/session'
import { kopieerStap, migratieStatus, verwijderOudeStap } from '@/lib/bestanden-migratie'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/* Migratie bestaande openbare bestanden → privé-opslag. Alleen de eigenaar; draait alleen op een knopdruk.
   GET: status (aantallen). POST { actie: 'kopieer' | 'verwijder-oud', bevestiging?, overslaan? }: één stap. */

async function eigenaar() {
  const s = await requireSession()
  return !!s && heeftRol(s, 'eigenaar')
}

export async function GET() {
  if (!await eigenaar()) return NextResponse.json({ error: 'Alleen de eigenaar' }, { status: 403 })
  try {
    return NextResponse.json(await migratieStatus())
  } catch (err: any) {
    console.error('[bestanden migratie status]', err)
    return NextResponse.json({ error: 'Status ophalen mislukt: ' + (err?.message ?? 'onbekend') }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  if (!await eigenaar()) return NextResponse.json({ error: 'Alleen de eigenaar' }, { status: 403 })
  const body = await req.json().catch(() => ({}))
  try {
    if (body?.actie === 'kopieer') {
      const overslaan = Array.isArray(body.overslaan) ? body.overslaan.filter((u: unknown) => typeof u === 'string').slice(0, 500) : []
      return NextResponse.json(await kopieerStap(15, overslaan))
    }
    if (body?.actie === 'verwijder-oud') {
      if (body.bevestiging !== 'VERWIJDEREN') return NextResponse.json({ error: 'Bevestiging ontbreekt' }, { status: 400 })
      return NextResponse.json(await verwijderOudeStap(25))
    }
    return NextResponse.json({ error: 'Onbekende actie' }, { status: 400 })
  } catch (err: any) {
    console.error('[bestanden migratie]', err)
    return NextResponse.json({ error: 'Stap mislukt: ' + (err?.message ?? 'onbekend') }, { status: 500 })
  }
}
