import { sql } from '@/lib/db'
import { ensureProductenTabel } from '@/lib/producten'
import { leesInstelling } from '@/lib/instellingen'

// Standaard voor een thuisbatterij-offerte: het blok "Thuisbatterij" plus de offerteregels.
// Gedeeld door app/api/instellingen/batterij-standaard en het startpakket Thuisbatterij (lib/pakketten.ts).

export const BATTERIJ_STANDAARD_SLEUTEL = 'batterij_standaard'

export type BatterijStandaardData = { batterij: any; regels: any[]; bron: 'opgeslagen' | 'start' }

/** Startversie uit de productlijst (AlphaESS SMILE-G3-T10 + 3 × 9,3 kWh + installatiepakket). */
export async function startBatterijStandaard(): Promise<BatterijStandaardData | null> {
  await ensureProductenTabel()
  const rows = await sql`SELECT * FROM producten WHERE seed_sleutel IN
    ('alphaess-smile-g3-t10', 'alphaess-smile-g3', 'installatiepakket-thuisbatterij') AND actief = TRUE`
  const p = (k: string) => rows.find((r: any) => r.seed_sleutel === k)
  const omv = p('alphaess-smile-g3-t10'), mod = p('alphaess-smile-g3'), inst = p('installatiepakket-thuisbatterij')
  if (!omv && !mod) return null
  const regel = (r: any, aantal: number) => ({
    omschrijving: r.omschrijving || [r.merk, r.model].filter(Boolean).join(' '),
    beschrijving: '', aantal, prijs: Number(r.verkoopprijs_ex ?? 0), btw: Number(r.btw_pct ?? 21), product_id: Number(r.id),
    ...(r.inkoopprijs_ex !== null && r.inkoopprijs_ex !== undefined ? { inkoop_ex: Number(r.inkoopprijs_ex) } : {}),
  })
  return {
    bron: 'start',
    regels: [omv && regel(omv, 1), mod && regel(mod, 3), inst && regel(inst, 1)].filter(Boolean),
    batterij: {
      omvormer_id: omv ? Number(omv.id) : null,
      module_id: mod ? Number(mod.id) : null,
      modules: 3,
      aanvraag: 'Thuisbatterij bij bestaande zonnepanelen',
      aansluiting: '3-fase',
      rekenvoorbeeld: { aan: true, laad1: 0.10, lever1: 0.34, kwh1: 10, laad2: 0.06, lever2: 0.30, kwh2: 6 },
      noodstroom: { stand: 'optie' },
      // Btw-teruggaaf staat uit: een particulier krijgt de btw op een thuisbatterij in principe niet terug
      btw: { aan: false },
    },
  }
}

/** De opgeslagen standaard, of anders de startversie uit de productlijst. */
export async function leesBatterijStandaard(): Promise<BatterijStandaardData | null> {
  const opgeslagen = await leesInstelling<Omit<BatterijStandaardData, 'bron'>>(BATTERIJ_STANDAARD_SLEUTEL)
  return opgeslagen?.batterij ? { ...opgeslagen, bron: 'opgeslagen' } : await startBatterijStandaard()
}
