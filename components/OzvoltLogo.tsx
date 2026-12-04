// Ozvolt-logo zoals op de website (components/Logo.tsx in ozvolt-website): drie verspringende
// balken + "Ozvolt" + "Elektrotechniek". Alle maten volgen uit u = 0,14 x lettergrootte.
// De letter is Outfit; de pagina moet --font-outfit zetten (lib/offerte-fonts.ts of de klantlayout).

type Variant = 'pos' | 'neg'

const ACCENT = '#3E8EDE'
const KLEUREN: Record<Variant, [string, string, string, string]> = {
  //       Oz         volt + sub  balk 1     balk 2
  pos: ['#1C2A44', '#5B7A99', '#1C2A44', '#5B7A99'],
  neg: ['#FFFFFF', '#9DB8D3', '#FFFFFF', '#9DB8D3'],
}

export default function OzvoltLogo({ size = 32, variant = 'pos', sub = true }: {
  /** lettergrootte van "Ozvolt" in px */
  size?: number
  variant?: Variant
  sub?: boolean
}) {
  const [c1, c2, b1, b2] = KLEUREN[variant]
  const s = size
  const u = s * 0.14
  const iconH = s * 0.7
  const px = (n: number) => `${Math.round(n * 10) / 10}px`
  return (
    <span
      role="img"
      aria-label="Ozvolt Elektrotechniek"
      style={{ display: 'inline-flex', alignItems: 'baseline', gap: px(u), fontFamily: "var(--font-outfit), 'Outfit', system-ui, sans-serif" }}
    >
      <svg viewBox="0 0 46 50" width={(iconH * 46) / 50} height={iconH} aria-hidden="true">
        <rect x="10" y="0" width="36" height="10" rx="5" fill={b1} />
        <rect x="0" y="20" width="46" height="10" rx="5" fill={b2} />
        <rect x="20" y="40" width="26" height="10" rx="5" fill={ACCENT} />
      </svg>
      <span style={{ display: 'flex', flexDirection: 'column' }} aria-hidden="true">
        <span style={{ fontWeight: 700, fontSize: px(s), lineHeight: px(s * 0.7), height: px(s * 0.7), letterSpacing: px(-0.02 * s), whiteSpace: 'nowrap', display: 'block' }}>
          <span style={{ color: c1 }}>Oz</span>
          <span style={{ color: c2, marginLeft: px(-0.025 * s) }}>volt</span>
        </span>
        {sub && (
          <span style={{ display: 'flex', justifyContent: 'space-between', marginTop: px(u), padding: `0 ${px(s * 0.02)}`, fontWeight: 600, fontSize: px(s * 0.16), lineHeight: 0.75, color: c2 }}>
            {'ELEKTROTECHNIEK'.split('').map((l, i) => <span key={i}>{l}</span>)}
          </span>
        )}
      </span>
    </span>
  )
}
