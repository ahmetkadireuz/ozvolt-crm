export const dynamic = 'force-dynamic'
export const revalidate = 0

import type { Metadata } from 'next'
import { getSession } from '@/lib/session'
import { alleProducten, productVoorRol, rolUitSessie } from '@/lib/producten'
import { magMargesZien } from '@/lib/producten-shared'
import { allePakketten } from '@/lib/pakketten'
import SubTabs, { PRODUCTEN_TABS } from '@/components/SubTabs'
import { Melding } from '@/components/ui'
import PakkettenClient from './PakkettenClient'

export const metadata: Metadata = { title: 'Offertepakketten' }

export default async function PakkettenPage() {
  const rol = rolUitSessie(await getSession())
  if (!magMargesZien(rol)) {
    return (
      <>
        <SubTabs tabs={PRODUCTEN_TABS} label="Producten & prijzen" />
        <Melding soort="info">Offertepakketten beheert alleen de eigenaar.</Melding>
      </>
    )
  }
  // Na elkaar: allePakketten maakt zo nodig eerst de tabellen en startpakketten aan
  const pakketten = await allePakketten(rol)
  const rows = await alleProducten({ alleenActief: true })
  const producten = rows.map(r => productVoorRol(r, rol))
  return (
    <>
      <SubTabs tabs={PRODUCTEN_TABS} label="Producten & prijzen" />
      <PakkettenClient pakketten={pakketten} producten={producten} />
    </>
  )
}
