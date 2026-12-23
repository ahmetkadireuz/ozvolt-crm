import { bewaarBestand, FOTO_TYPES, type BestandSoort } from '@/lib/bestanden'

// Foto's opslaan (privé, via lib/bestanden). De browser verkleint ze vóór het uploaden
// (lib/foto-verkleinen.ts); hier alleen controleren en wegzetten.
// De teruggegeven url is altijd /api/bestanden/<id>, nooit een openbare Blob-URL.

export const MAX_FOTO_BYTES = 6 * 1024 * 1024

export async function bewaarFoto(
  file: File | null,
  eigenaar: { soort: BestandSoort; klant_id?: number | null; offerte_id?: number | null },
): Promise<{ url: string } | { fout: string; status: number }> {
  const r = await bewaarBestand(file, { ...eigenaar, toegestaan: FOTO_TYPES, maxBytes: MAX_FOTO_BYTES })
  if ('fout' in r) return r
  return { url: r.url }
}
