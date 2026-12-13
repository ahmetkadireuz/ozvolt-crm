import { sql } from '@/lib/db'
import { publiekeProducten } from '@/lib/thuisbatterij-server'
import { kiesLaadpaal, leesLaadpaal, regelProductIds, type LaadpaalWeergave } from '@/lib/laadpaal'

let _kolom = false
/** Lazy: kolom laadpaal op offertes (productgegevens vastgelegd bij tekenen). */
export async function ensureLaadpaalKolom(): Promise<void> {
  if (_kolom) return
  await sql`ALTER TABLE offertes ADD COLUMN IF NOT EXISTS laadpaal JSONB`
  _kolom = true
}

const isGetekend = (o: any) => !!o?.accepted_at || o?.status === 'geaccepteerd'

/** Actuele laadpaal van de offerteregels (publieke velden), of null. */
async function actueleLaadpaal(regels: unknown): Promise<LaadpaalWeergave | null> {
  const ids = regelProductIds(typeof regels === 'string' ? safeJson(regels) : regels)
  if (ids.length === 0) return null
  const p = kiesLaadpaal(ids, await publiekeProducten(ids))
  return p ? { product: p } : null
}

function safeJson(s: string): unknown {
  try { return JSON.parse(s) } catch { return [] }
}

/**
 * Voor de klantweergave: zolang de offerte niet getekend is de actuele productgegevens (bv. een
 * later geüploade foto); na tekenen alleen wat bij het tekenen is vastgelegd, zodat een getekende
 * offerte achteraf niet verandert. Getekend zonder vastlegging (vóór deze functie) = geen laadpaal-blok.
 * Fouten geven null: de offerte ziet er dan uit zoals zonder laadpaal.
 */
export async function laadpaalVoorWeergave(o: any): Promise<LaadpaalWeergave | null> {
  if (isGetekend(o)) return leesLaadpaal(o?.laadpaal)
  try {
    return await actueleLaadpaal(o?.regels)
  } catch (err) {
    console.error('[laadpaal] producten ophalen mislukt:', err)
    return null
  }
}

/**
 * Bij tekenen (of handmatig op geaccepteerd zetten): de getoonde laadpaalgegevens vastleggen.
 * Eenmalig (alleen als er nog niets staat); ook "geen laadpaal" wordt vastgelegd. Best effort:
 * een fout mag het tekenen niet tegenhouden.
 */
export async function legLaadpaalVast(offerteId: number): Promise<void> {
  try {
    await ensureLaadpaalKolom()
    const rows = await sql`SELECT regels, laadpaal FROM offertes WHERE id = ${offerteId}`
    if (!rows[0] || rows[0].laadpaal != null) return
    const lp = await actueleLaadpaal(rows[0].regels)
    const vast = { vastgelegd_op: new Date().toISOString(), product: lp?.product ?? null }
    await sql`UPDATE offertes SET laadpaal = ${JSON.stringify(vast)}::jsonb WHERE id = ${offerteId} AND laadpaal IS NULL`
  } catch (err) {
    console.error('[laadpaal] vastleggen bij tekenen mislukt:', err)
  }
}
