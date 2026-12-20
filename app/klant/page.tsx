export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { getKlantSessie } from '@/lib/klant-sessie'

// /klant zelf heeft geen inhoud: ingelogde klant naar het overzicht, anders naar "geen toegang".
// Zonder deze pagina gaf /klant een 404 binnen de kale root-layout (zonder <html>/<body>)
// en bleef het scherm wit (React #418/#423, HierarchyRequestError).
export default async function KlantStart() {
  const klantId = await getKlantSessie().catch(() => null)
  redirect(klantId ? '/klant/dashboard' : '/klant/geen-toegang')
}
