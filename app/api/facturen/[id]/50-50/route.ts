import { NextRequest, NextResponse } from 'next/server'
import { requireSession } from '@/lib/session'
import { splitsInVoorschot, maakSplitsingOngedaan, herstelSplitsing } from '@/lib/facturen'
import { vervangTikkieNaBedragwijziging } from '@/lib/tikkie'
import { maakDefinitief } from '@/lib/factuur-definitief'
import { syncNaarMoneybird, naCreditnota } from '@/lib/moneybird-sync'
import { eigenFoutmelding } from '@/lib/foutmelding'

// 50/50 = voorschotfactuur (50%) + eindfactuur (rest). Twee echte facturen, elk één keer in Moneybird.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireSession()) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })

  const { id } = await params
  const factuurId = parseInt(id)
  if (isNaN(factuurId)) return NextResponse.json({ error: 'Ongeldig ID' }, { status: 400 })

  const body = await req.json().catch(() => ({}))
  const enabled = !!body?.enabled

  try {
    // Scheefgelopen splitsing (voorschot niet precies de helft) in één stap rechtzetten
    if (body?.herstel) {
      const r = await herstelSplitsing(factuurId)
      if (r.creditnota) {
        // Definitieve helft gecrediteerd: creditnota naar Moneybird, de nieuwe factuur meteen definitief
        await naCreditnota(r.creditnota.creditId)
        await maakDefinitief(r.creditnota.nieuwId, { reden: 'vervangt gecrediteerde factuur' })
        return NextResponse.json({ ok: true, ...r, naar: r.creditnota.nieuwId })
      }
      // Bedrag gewijzigd: de oude Tikkie klopt niet meer; meteen een nieuwe voor het juiste bedrag
      for (const w of r.gewijzigd) await vervangTikkieNaBedragwijziging(w.id)
      // Een eindfactuur die met de voorschotfactuur mee definitief werd, ook naar Moneybird
      await syncNaarMoneybird(r.eindId)
      return NextResponse.json({ ok: true, ...r })
    }
    if (enabled) {
      const r = await splitsInVoorschot(factuurId)
      return NextResponse.json({ ok: true, ...r })
    }
    await maakSplitsingOngedaan(factuurId)
    return NextResponse.json({ ok: true })
  } catch (err) {
    return NextResponse.json({ error: eigenFoutmelding(err, 'Fout bij splitsen', '[factuur 50-50]') }, { status: 400 })
  }
}
