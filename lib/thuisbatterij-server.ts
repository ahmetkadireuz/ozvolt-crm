import { sql } from '@/lib/db'
import { ensureProductenTabel } from '@/lib/producten'
import { STANDAARD_OMSLAG, leesInstelling } from '@/lib/instellingen'
import { berekenSysteem, leesBatterij, leesPubliekProduct, type BatterijConfig, type Foto, type PubliekProduct } from '@/lib/thuisbatterij'
import { alphaessOmslag } from '@/lib/alphaess-renders'

let _kolom = false
/** Lazy: kolom batterij op offertes (invoer van het blok "Thuisbatterij"). */
export async function ensureBatterijKolom(): Promise<void> {
  if (_kolom) return
  await sql`ALTER TABLE offertes ADD COLUMN IF NOT EXISTS batterij JSONB`
  _kolom = true
}

/** Publieke productgegevens per id (ook gebruikt door lib/laadpaal-server.ts). */
export async function publiekeProducten(ids: number[]): Promise<Map<number, PubliekProduct>> {
  const uniek = Array.from(new Set(ids.filter(Boolean)))
  const uit = new Map<number, PubliekProduct>()
  if (uniek.length === 0) return uit
  await ensureProductenTabel()
  // Alleen publieke kolommen: nooit inkoop, leverancier of interne notities
  const rows = await sql`
    SELECT id, categorie, merk, model, variant, capaciteit_kwh, garantie_jaren, omvormer_geintegreerd,
           specs, foto_url, foto_alt, datasheet_bron
    FROM producten WHERE id = ANY(${uniek}::int[])
  `
  for (const r of rows) { const p = leesPubliekProduct(r); if (p) uit.set(p.id, p) }
  return uit
}

/** Bij opslaan: invoer controleren en de publieke productgegevens erbij vastleggen. */
export async function batterijVoorOpslaan(invoer: unknown): Promise<BatterijConfig | null> {
  const c = leesBatterij(invoer)
  if (!c) return null
  delete c.standaard_omslag
  const p = await publiekeProducten([c.omvormer_id ?? 0, c.module_id ?? 0])
  c.snapshot = {
    omvormer: c.omvormer_id ? p.get(c.omvormer_id) ?? null : null,
    module: c.module_id ? p.get(c.module_id) ?? null : null,
  }
  return c
}

/**
 * Voor de klantweergave: zolang de offerte niet getekend is, de actuele productgegevens
 * (bv. een later geüploade productfoto); na tekenen de vastgelegde gegevens. Plus de standaard
 * omslagfoto uit de instellingen. Fouten vallen terug op wat er is opgeslagen.
 */
export async function batterijVoorWeergave(o: any): Promise<BatterijConfig | null> {
  const c = leesBatterij(o?.batterij)
  if (!c) return null
  const getekend = !!o.accepted_at || o.status === 'geaccepteerd'
  if (!getekend || !c.snapshot) {
    try {
      const p = await publiekeProducten([c.omvormer_id ?? 0, c.module_id ?? 0])
      c.snapshot = {
        omvormer: (c.omvormer_id && p.get(c.omvormer_id)) || c.snapshot?.omvormer || null,
        module: (c.module_id && p.get(c.module_id)) || c.snapshot?.module || null,
      }
    } catch (err) {
      console.error('[thuisbatterij] producten ophalen mislukt:', err)
    }
  }
  if (!c.omslag_foto) {
    // Bekende opstelling (AlphaESS G3): de officiële render van precies dit systeem
    const render = alphaessOmslag(berekenSysteem(c))
    if (render) {
      c.standaard_omslag = render
      return c
    }
    try {
      const f = await leesInstelling<Foto>(STANDAARD_OMSLAG)
      if (f?.url) c.standaard_omslag = { url: f.url, alt: f.alt ?? '' }
    } catch (err) {
      console.error('[thuisbatterij] standaard omslag ophalen mislukt:', err)
    }
  }
  return c
}
