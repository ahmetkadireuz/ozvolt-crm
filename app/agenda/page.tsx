export const dynamic = 'force-dynamic'
export const revalidate = 0

import type { Metadata } from 'next'
import { sql } from '@/lib/db'
import { ensureAgendaKolommen } from '@/lib/agenda'
import { vandaagSleutel } from '@/lib/tijd'
import AgendaClient, { type AgendaItem } from './AgendaClient'

export const metadata: Metadata = { title: 'Agenda' }

const iso = (v: unknown) => (v == null ? null : new Date(v as string).toISOString())

export default async function AgendaPage() {
  await ensureAgendaKolommen()
  const [items, klanten, klussen] = await Promise.all([
    sql`
      SELECT a.id, a.titel, a.datum_start, a.datum_eind, a.notities, a.status, a.klant_id, a.klus_id, a.tijd_nl,
             k.naam AS klant_naam, kl.type_werk AS klus_naam
      FROM agenda_items a
      LEFT JOIN klanten k ON k.id = a.klant_id
      LEFT JOIN klussen kl ON kl.id = a.klus_id
      ORDER BY a.datum_start ASC
    `,
    sql`SELECT id, naam FROM klanten ORDER BY naam`,
    sql`SELECT id, type_werk, klant_id FROM klussen ORDER BY aangemaakt_op DESC LIMIT 200`,
  ])

  // Tijdstippen als ISO-tekst doorgeven: server en browser rekenen daarna allebei in Europe/Amsterdam (lib/tijd.ts)
  const lijst: AgendaItem[] = items.map((i: any) => ({
    id: i.id, titel: i.titel, datum_start: iso(i.datum_start)!, datum_eind: iso(i.datum_eind),
    notities: i.notities, status: i.status ?? 'gepland', klant_id: i.klant_id, klus_id: i.klus_id,
    klant_naam: i.klant_naam, klus_naam: i.klus_naam, tijd_nl: !!i.tijd_nl,
  }))

  const nu = new Date()
  return (
    <AgendaClient
      items={lijst}
      klanten={klanten as any[]}
      klussen={klussen as any[]}
      vandaag={vandaagSleutel(nu)}
      nu={nu.toISOString()}
    />
  )
}
