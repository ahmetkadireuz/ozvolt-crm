import { NextRequest, NextResponse } from 'next/server'
import { allePakketten, leesPakketInvoer, pakketAanmaken, pakketOphalen } from '@/lib/pakketten'
import { eigenaarOf403, lezerOf403 } from './eigenaar'

export const dynamic = 'force-dynamic'

// GET /api/pakketten?actief=1 — pakketten met regels en actuele productprijzen (alleen eigenaar)
export async function GET(req: NextRequest) {
  const a = await lezerOf403()
  if ('fout' in a) return a.fout
  const pakketten = await allePakketten(a.rol, { alleenActief: req.nextUrl.searchParams.get('actief') === '1' })
  return NextResponse.json({ pakketten }, { headers: { 'Cache-Control': 'no-store' } })
}

// POST /api/pakketten — nieuw pakket
export async function POST(req: NextRequest) {
  const a = await eigenaarOf403()
  if ('fout' in a) return a.fout
  const invoer = leesPakketInvoer(await req.json().catch(() => null))
  if ('fout' in invoer) return NextResponse.json({ error: invoer.fout }, { status: 400 })
  const id = await pakketAanmaken(invoer.waarden)
  return NextResponse.json({ pakket: await pakketOphalen(id, a.rol) })
}
