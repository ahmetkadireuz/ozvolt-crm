import type { Foto, Systeem } from '@/lib/thuisbatterij'

// Officiële productrenders van AlphaESS (downloadcentrum osc.alphaess.com, land NL), bijgesneden
// en als WebP met transparante achtergrond in public/producten/alphaess.

export const ALPHAESS_RENDERS = {
  t10: '/producten/alphaess/alphaess-g3-t10-1x-9-3s.webp',
  bat93: '/producten/alphaess/alphaess-g3-bat-9-3s-rechts.webp',
} as const

/** Opstelling omvormer + N modules van 9,3 kWh, zoals AlphaESS ze levert (N = 1 t/m 3). */
const OPSTELLING: Record<number, string> = {
  1: '/producten/alphaess/alphaess-g3-t10-1x-9-3s.webp',
  2: '/producten/alphaess/alphaess-g3-t10-2x-9-3s.webp',
  3: '/producten/alphaess/alphaess-g3-t10-3x-9-3s.webp',
}

const getalNl = (n: number) => n.toLocaleString('nl-NL', { maximumFractionDigits: 1 })

/**
 * Omslag voor een AlphaESS G3-offerte: de render van precies deze opstelling (T-serie omvormer
 * met 1 t/m 3 modules SMILE-G3-BAT-9.3S). Anders null.
 */
export function alphaessOmslag(s: Systeem): Foto | null {
  const omvormer = s.omvormer?.model ?? ''
  const batterij = s.module?.model ?? ''
  if (!/^SMILE-G3-T\d+$/i.test(omvormer) || !/^SMILE-G3-BAT-9\.3S$/i.test(batterij)) return null
  const url = OPSTELLING[s.modules]
  if (!url) return null
  return {
    url,
    alt: `AlphaESS ${omvormer} met ${s.modules === 1 ? 'één batterijmodule' : `${s.modules} batterijmodules`} SMILE-G3-BAT-9.3S${s.totaalKwh ? `, samen ${getalNl(s.totaalKwh)} kWh` : ''}`,
    vrijstaand: true,
  }
}
