export const dynamic = 'force-dynamic'
export const revalidate = 0

import type { Metadata } from 'next'
import { getSession } from '@/lib/session'
import { alleProducten, isEigenaar, productVoorRol, rolUitSessie } from '@/lib/producten'
import ProductenClient from './ProductenClient'

export const metadata: Metadata = { title: 'Producten & prijzen' }

export default async function ProductenPage() {
  const rol = rolUitSessie(await getSession())
  const rows = await alleProducten()
  const producten = rows.map(r => productVoorRol(r, rol))
  return <ProductenClient producten={producten} eigenaar={isEigenaar(rol)} />
}
