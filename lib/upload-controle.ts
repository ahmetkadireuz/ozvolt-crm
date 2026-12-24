/**
 * Controle van geüploade bestanden op de INHOUD (magic bytes), niet op de naam of de
 * door de browser opgegeven mime. Puur bestand (geen server-imports), dus ook bruikbaar in tests.
 *
 * Patroon in een uploadroute:
 *   const teGroot = uploadTeGroot(req, MAX_BYTES)       // vóór req.formData(): niet eerst alles inlezen
 *   if (teGroot) return teGroot
 *   const form = await req.formData()
 *   const r = await controleerUpload(form.get('file'), { toegestaan: FOTO_TYPES, maxBytes: MAX_BYTES })
 *   if (!r.ok) return NextResponse.json({ error: r.fout }, { status: r.status })
 *   // r.buf, r.type, r.mime — bestandsnaam zelf verzinnen, nooit file.name als pad gebruiken
 */
import { NextResponse } from 'next/server'

export type BestandType = 'jpg' | 'png' | 'gif' | 'webp' | 'heic' | 'pdf'

export const MIME: Record<BestandType, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  heic: 'image/heic',
  pdf: 'application/pdf',
}

export const TYPE_NAMEN: Record<BestandType, string> = {
  jpg: 'JPG', png: 'PNG', gif: 'GIF', webp: 'WebP', heic: 'HEIC', pdf: 'PDF',
}

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const HEIC_MERKEN = /^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/

/**
 * Type vaststellen aan de hand van de eerste bytes:
 *   JPEG FF D8 FF · PNG 89 50 4E 47 0D 0A 1A 0A · GIF 'GIF87a'/'GIF89a'
 *   WEBP 'RIFF' .... 'WEBP' · HEIC .... 'ftyp' + heic/mif1/… · PDF '%PDF-'
 * Onbekend → null.
 */
export function herkenType(buf: Uint8Array): BestandType | null {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength)
  if (b.length < 12) return null
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg'
  if (b.subarray(0, 8).equals(PNG_SIG)) return 'png'
  const kop6 = b.toString('latin1', 0, 6)
  if (kop6 === 'GIF87a' || kop6 === 'GIF89a') return 'gif'
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp'
  if (b.toString('latin1', 0, 5) === '%PDF-') return 'pdf'
  if (b.toString('latin1', 4, 8) === 'ftyp' && HEIC_MERKEN.test(b.toString('latin1', 8, 12))) return 'heic'
  return null
}

export function typeUitMime(mime: string): BestandType | null {
  return (Object.keys(MIME) as BestandType[]).find(t => MIME[t] === mime) ?? null
}

/** Weergavenaam opschonen (nooit als opslagpad gebruiken): geen pad-tekens of controletekens. */
export function netteNaam(naam: unknown): string | null {
  if (typeof naam !== 'string') return null
  const n = naam.normalize('NFKC').replace(/[\u0000-\u001f\u007f"\\/<>]/g, '').trim().slice(0, 120)
  return n || null
}

/** Ruimte voor de multipart-omhulling en de overige formuliervelden bovenop het bestand zelf. */
const MULTIPART_MARGE = 1024 * 1024

/**
 * 413 als de aanvraag (volgens Content-Length) duidelijk groter is dan het toegestane bestand.
 * Aanroepen vóór req.formData(), zodat een enorme upload niet eerst helemaal in het geheugen komt.
 * De echte grootte van het bestand controleert controleerUpload daarna nog.
 */
export function uploadTeGroot(req: Request, maxBytes: number): NextResponse | null {
  const lengte = Number(req.headers.get('content-length') ?? '0')
  if (Number.isFinite(lengte) && lengte > maxBytes + MULTIPART_MARGE) {
    return NextResponse.json({ error: `Bestand is te groot (max. ${Math.round(maxBytes / 1024 / 1024)} MB)` }, { status: 413 })
  }
  return null
}

export type UploadResultaat =
  | { ok: true; buf: Buffer; type: BestandType; mime: string; grootte: number; naam: string | null }
  | { ok: false; fout: string; status: number }

/**
 * Controleert een bestand uit FormData: aanwezig, niet leeg, niet te groot en een toegestaan
 * type op basis van de inhoud. Geeft de bytes terug zodat de aanroeper ze niet opnieuw leest.
 */
export async function controleerUpload(
  file: FormDataEntryValue | File | null | undefined,
  o: { toegestaan: BestandType[]; maxBytes: number },
): Promise<UploadResultaat> {
  if (!file || typeof file === 'string' || typeof (file as File).arrayBuffer !== 'function') {
    return { ok: false, fout: 'Geen bestand', status: 400 }
  }
  const f = file as File
  if (f.size <= 0) return { ok: false, fout: 'Leeg bestand', status: 400 }
  if (f.size > o.maxBytes) {
    return { ok: false, fout: `Bestand is te groot (max. ${Math.round(o.maxBytes / 1024 / 1024)} MB)`, status: 400 }
  }
  const buf = Buffer.from(await f.arrayBuffer())
  // Dubbel: File.size kan in theorie afwijken van de echte inhoud
  if (buf.length <= 0 || buf.length > o.maxBytes) {
    return { ok: false, fout: `Bestand is te groot (max. ${Math.round(o.maxBytes / 1024 / 1024)} MB)`, status: 400 }
  }
  const type = herkenType(buf)
  if (!type || !o.toegestaan.includes(type)) {
    return { ok: false, fout: `Alleen ${o.toegestaan.map(t => TYPE_NAMEN[t]).join(', ')} toegestaan`, status: 400 }
  }
  return { ok: true, buf, type, mime: MIME[type], grootte: buf.length, naam: netteNaam(f.name) }
}
