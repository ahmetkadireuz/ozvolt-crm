import { NextRequest, NextResponse } from 'next/server'
import { requireSession } from '@/lib/session'
import { pushInstellingen, zetPushInstelling, isPushSoort } from '@/lib/melding'

export const dynamic = 'force-dynamic'

// Welke soorten pushmeldingen staan aan (geldt voor alle toestellen van de eigenaar)
export async function GET() {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  return NextResponse.json({ instellingen: await pushInstellingen() })
}

export async function PUT(req: NextRequest) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const { soort, aan } = await req.json().catch(() => ({}))
  if (!isPushSoort(soort) || typeof aan !== 'boolean') {
    return NextResponse.json({ error: 'Ongeldige instelling' }, { status: 400 })
  }
  await zetPushInstelling(soort, aan)
  return NextResponse.json({ ok: true, instellingen: await pushInstellingen() })
}
