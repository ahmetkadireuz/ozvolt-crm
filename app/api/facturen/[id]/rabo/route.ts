import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { requireSession } from '@/lib/session'
import { controleerPoging, ensureBetaalpogingen } from '@/lib/betaalpogingen'
import { eigenFoutmelding } from '@/lib/foutmelding'

export const runtime = 'nodejs'

// "Status nagaan bij Rabo" op het factuurscherm: vangnet voor een gemiste webhook
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  const { id } = await params
  await ensureBetaalpogingen()
  const pogingen = await sql`
    SELECT id FROM betaalpogingen
    WHERE factuur_id = ${parseInt(id)} AND provider = 'rabo' AND provider_order_id IS NOT NULL
      AND status IN ('aangemaakt', 'open', 'vervangen')
    ORDER BY id DESC LIMIT 5
  `
  if (pogingen.length === 0) return NextResponse.json({ ok: true, melding: 'Geen lopende betaalpogingen.' })
  const uit: string[] = []
  for (const p of pogingen) {
    try { uit.push(await controleerPoging(p.id)) } catch (err) { uit.push('✗ ' + eigenFoutmelding(err, 'Controleren mislukt', '[factuur rabo controle]')) }
  }
  return NextResponse.json({ ok: true, melding: uit.join(' · ') })
}
