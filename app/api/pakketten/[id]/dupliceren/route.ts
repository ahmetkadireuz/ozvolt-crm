import { NextRequest, NextResponse } from 'next/server'
import { pakketDupliceren, pakketOphalen } from '@/lib/pakketten'
import { eigenaarOf403, parseId } from '../../eigenaar'

export const dynamic = 'force-dynamic'

// POST /api/pakketten/[id]/dupliceren — kopie met " (kopie)" achter de naam
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const a = await eigenaarOf403()
  if ('fout' in a) return a.fout
  const id = parseId((await params).id)
  if (!id) return NextResponse.json({ error: 'Ongeldig id' }, { status: 400 })
  const nieuw = await pakketDupliceren(id)
  if (!nieuw) return NextResponse.json({ error: 'Niet gevonden' }, { status: 404 })
  return NextResponse.json({ pakket: await pakketOphalen(nieuw, a.rol) })
}
