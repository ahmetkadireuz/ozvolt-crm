import { NextRequest, NextResponse } from 'next/server'
import { requireSession } from '@/lib/session'
import { pasTermijnBedragAan } from '@/lib/facturen'
import { vervangTikkieNaBedragwijziging } from '@/lib/tikkie'
import { maakDefinitief } from '@/lib/factuur-definitief'
import { naCreditnota } from '@/lib/moneybird-sync'
import { leesBedrag } from '@/lib/bedrag'
import { eigenFoutmelding } from '@/lib/foutmelding'

// Meer-/minderwerk op een nog open voorschot- of eindfactuur: nieuw bedrag via één correctieregel.
// Alleen deze factuur verandert; de andere helft van de splitsing blijft zoals hij is.
async function verwerk(req: NextRequest, params: Promise<{ id: string }>, verwijderen: boolean) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })

  const { id } = await params
  const factuurId = parseInt(id)
  if (isNaN(factuurId)) return NextResponse.json({ error: 'Ongeldig ID' }, { status: 400 })

  try {
    let invoer: { bedrag: number; inclBtw: boolean; omschrijving: string } | null = null
    if (!verwijderen) {
      const body = await req.json().catch(() => ({}))
      // Nederlandse notatie: "1.234,56" is 1234,56 en niet 1,23 (zie lib/bedrag.ts)
      const gelezen = leesBedrag(body?.bedrag, { naam: 'Bedrag' })
      if (!gelezen.ok) return NextResponse.json({ error: gelezen.fout }, { status: 400 })
      if (gelezen.leeg) return NextResponse.json({ error: 'Vul het nieuwe bedrag in' }, { status: 400 })
      invoer = { bedrag: gelezen.waarde, inclBtw: body?.inclBtw !== false, omschrijving: String(body?.omschrijving ?? '') }
    }
    const r = await pasTermijnBedragAan(factuurId, invoer)
    if (r.creditnota) {
      // Definitieve termijn: gecrediteerd + nieuwe factuur met het nieuwe bedrag (meteen definitief)
      await naCreditnota(r.creditnota.creditId)
      await maakDefinitief(r.creditnota.nieuwId, { reden: 'vervangt gecrediteerde factuur' })
      return NextResponse.json({ ok: true, ...r, naar: r.creditnota.nieuwId })
    }
    // Ander bedrag: de oude Tikkie klopt niet meer; meteen een nieuwe voor het nieuwe bedrag
    if (r.gewijzigd) await vervangTikkieNaBedragwijziging(factuurId)
    return NextResponse.json({ ok: true, ...r })
  } catch (err) {
    return NextResponse.json({ error: eigenFoutmelding(err, 'Bedrag aanpassen mislukt', '[factuur bedrag]') }, { status: 400 })
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return verwerk(req, params, false)
}

/** Correctie verwijderen: de factuur krijgt weer het bedrag van de splitsing. */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return verwerk(req, params, true)
}
