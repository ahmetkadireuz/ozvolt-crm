// Browser: foto verkleinen vóór het uploaden, zodat hij snel laadt op de telefoon.
// Productfoto's met transparantie (PNG) blijven PNG; de rest wordt JPEG.

export async function verkleinFoto(file: File, maxZijde = 2000, kwaliteit = 0.82): Promise<File> {
  if (!file.type.startsWith('image/')) return file
  const bitmap = await createImageBitmap(file).catch(() => null)
  if (!bitmap) return file
  const schaal = Math.min(1, maxZijde / Math.max(bitmap.width, bitmap.height))
  const w = Math.round(bitmap.width * schaal)
  const h = Math.round(bitmap.height * schaal)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return file
  const png = file.type === 'image/png'
  if (!png) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h) }
  ctx.drawImage(bitmap, 0, 0, w, h)
  bitmap.close?.()
  const type = png ? 'image/png' : 'image/jpeg'
  const blob: Blob | null = await new Promise(res => canvas.toBlob(res, type, kwaliteit))
  if (!blob) return file
  // Al klein genoeg en niet verkleind: origineel houden
  if (schaal === 1 && blob.size >= file.size) return file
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
