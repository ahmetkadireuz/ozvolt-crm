import { put } from '@vercel/blob'

// Foto's opslaan in Vercel Blob. De browser verkleint ze vóór het uploaden
// (lib/foto-verkleinen.ts); hier alleen controleren en wegzetten.

const TOEGESTAAN = ['image/jpeg', 'image/png', 'image/webp']
const MAX_BYTES = 6 * 1024 * 1024

export async function bewaarFoto(file: File | null, map: string): Promise<{ url: string } | { fout: string; status: number }> {
  if (!file || typeof file === 'string') return { fout: 'Geen bestand', status: 400 }
  if (!TOEGESTAAN.includes(file.type)) return { fout: 'Alleen JPG, PNG of WebP', status: 400 }
  if (file.size > MAX_BYTES) return { fout: 'Foto is te groot (max. 6 MB)', status: 400 }
  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
  const naam = file.name.replace(/\.[a-z0-9]+$/i, '').replace(/[^a-z0-9\-_]/gi, '_').slice(0, 60) || 'foto'
  const blob = await put(`fotos/${map}/${Date.now()}-${naam}.${ext}`, file, {
    access: 'public',
    contentType: file.type,
    cacheControlMaxAge: 60 * 60 * 24 * 365,
  })
  return { url: blob.url }
}
