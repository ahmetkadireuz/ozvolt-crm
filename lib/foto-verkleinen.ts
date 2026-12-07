// Browser: foto verkleinen vóór het uploaden, zodat hij snel laadt op de telefoon.
// Productfoto's met transparantie (PNG) blijven PNG; de rest wordt JPEG.
// Bij een PNG wordt een lege, transparante rand eerst weggesneden (productrenders van
// fabrikanten hebben vaak een groot leeg vlak rond het product), met een kleine marge.

/** Kader van de zichtbare pixels in een bitmap, of null als er niets weg te snijden valt. */
function zichtbaarKader(bitmap: ImageBitmap): { x: number; y: number; w: number; h: number } | null {
  // Zoeken op een verkleinde kopie: snel genoeg, ook voor 4K-renders
  const schaal = Math.min(1, 1000 / Math.max(bitmap.width, bitmap.height))
  const w = Math.max(1, Math.round(bitmap.width * schaal))
  const h = Math.max(1, Math.round(bitmap.height * schaal))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.drawImage(bitmap, 0, 0, w, h)
  const data = ctx.getImageData(0, 0, w, h).data
  let minX = w, minY = h, maxX = -1, maxY = -1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 8) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < 0) return null // helemaal transparant
  // Terug naar de echte maat, met een marge van 3% en een pixel speling voor de verkleining
  const marge = Math.round(Math.max(maxX - minX, maxY - minY) / schaal * 0.03) + Math.ceil(1 / schaal)
  const x = Math.max(0, Math.floor(minX / schaal) - marge)
  const y = Math.max(0, Math.floor(minY / schaal) - marge)
  const x2 = Math.min(bitmap.width, Math.ceil((maxX + 1) / schaal) + marge)
  const y2 = Math.min(bitmap.height, Math.ceil((maxY + 1) / schaal) + marge)
  // Minder dan 5% rand rondom: niet de moeite
  if ((x2 - x) * (y2 - y) > bitmap.width * bitmap.height * 0.9) return null
  return { x, y, w: x2 - x, h: y2 - y }
}

export async function verkleinFoto(file: File, maxZijde = 2000, kwaliteit = 0.82): Promise<File> {
  if (!file.type.startsWith('image/')) return file
  const bitmap = await createImageBitmap(file).catch(() => null)
  if (!bitmap) return file
  const png = file.type === 'image/png'
  const kader = (png ? zichtbaarKader(bitmap) : null) ?? { x: 0, y: 0, w: bitmap.width, h: bitmap.height }
  const bijgesneden = kader.w !== bitmap.width || kader.h !== bitmap.height
  const schaal = Math.min(1, maxZijde / Math.max(kader.w, kader.h))
  const w = Math.round(kader.w * schaal)
  const h = Math.round(kader.h * schaal)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return file
  if (!png) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h) }
  ctx.drawImage(bitmap, kader.x, kader.y, kader.w, kader.h, 0, 0, w, h)
  bitmap.close?.()
  const type = png ? 'image/png' : 'image/jpeg'
  const blob: Blob | null = await new Promise(res => canvas.toBlob(res, type, kwaliteit))
  if (!blob) return file
  // Al klein genoeg, niet verkleind en niet bijgesneden: origineel houden
  if (schaal === 1 && !bijgesneden && blob.size >= file.size) return file
  const naam = file.name.replace(/\.[a-z0-9]+$/i, '') + (png ? '.png' : '.jpg')
  return new File([blob], naam, { type })
}

/** Verkleinen en uploaden naar een endpoint dat { url } teruggeeft. */
export async function uploadFoto(endpoint: string, file: File, extra: Record<string, string> = {}, maxZijde = 2000): Promise<string> {
  const klein = await verkleinFoto(file, maxZijde)
  const fd = new FormData()
  fd.append('file', klein)
  for (const [k, v] of Object.entries(extra)) fd.append(k, v)
  const res = await fetch(endpoint, { method: 'POST', body: fd })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data?.url) throw new Error(data?.error ?? 'Uploaden mislukt')
  return data.url
}
