export const dynamic = 'force-dynamic'
export const revalidate = 0

import type { Metadata } from 'next'
import { getSession } from '@/lib/session'
import { alleProducten, isEigenaar, productVoorRol, rolUitSessie } from '@/lib/producten'
import { magMargesZien } from '@/lib/producten-shared'
import ProductenClient from './ProductenClient'
import SubTabs, { PRODUCTEN_TABS } from '@/components/SubTabs'

export const metadata: Metadata = { title: 'Producten & prijzen' }

export default async function ProductenPage() {
  const rol = rolUitSessie(await getSession())
  const rows = await alleProducten()
  const producten = rows.map(r => productVoorRol(r, rol))
  return (
    <>
      <SubTabs tabs={PRODUCTEN_TABS} label="Producten & prijzen" />
      <ProductenClient producten={producten} eigenaar={magMargesZien(rol)} alleenLezen={!isEigenaar(rol)} />
    </>
  )
}
