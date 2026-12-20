import type { ReactNode } from 'react'
import BedrijfFooter from '@/components/BedrijfFooter'
import { VERSIE_TEKSTEN } from '@/lib/bedrijf'

const CSS = `
  html, body { margin: 0; padding: 0; }
  body { background: #f1f4f9; color: #0d1b3e; -webkit-text-size-adjust: 100%;
    font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; -webkit-font-smoothing: antialiased; }
  .op-kop { background: #15233b; height: 64px; display: flex; align-items: center; padding: 0 20px; }
  .op-kop a { display: flex; align-items: center; gap: 14px; text-decoration: none; }
  .op-kop img { height: 28px; width: auto; display: block; }
  .op-kop span { color: rgba(255,255,255,.6); font-size: 12px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase;
    border-left: 1px solid rgba(255,255,255,.18); padding-left: 14px; }
  .op-main { max-width: 820px; margin: 0 auto; padding: 32px 16px 24px; }
  .op-doc { background: #fff; border: 1px solid #e3e9f1; border-radius: 18px; padding: 32px;
    box-shadow: 0 1px 2px rgba(15,23,42,.04), 0 4px 16px rgba(15,23,42,.04); }
  .op-doc h1 { font-size: clamp(24px, 4vw, 30px); font-weight: 800; letter-spacing: -.02em; margin: 0 0 6px; }
  .op-versie { font-size: 13px; color: #5f7390; margin: 0 0 24px; }
  .op-doc h2 { font-size: 17px; font-weight: 700; margin: 28px 0 8px; }
  .op-doc p, .op-doc li { font-size: 15px; line-height: 1.65; color: #334155; }
  .op-doc p { margin: 0 0 10px; }
  .op-doc ul, .op-doc ol { margin: 0 0 10px; padding-left: 22px; }
  .op-doc a { color: #1d4fa3; }
  .op-doc table { border-collapse: collapse; width: 100%; font-size: 14px; margin: 6px 0 12px; }
  .op-doc th, .op-doc td { text-align: left; border-bottom: 1px solid #eef2f7; padding: 8px 6px; vertical-align: top; color: #334155; }
  .op-doc th { color: #0d1b3e; font-weight: 600; }
  @media (max-width: 600px) {
    .op-kop { height: 56px; padding: 0 16px; }
    .op-kop img { height: 22px; }
    .op-main { padding: 16px 12px 16px; }
    .op-doc { padding: 20px 16px; border-radius: 14px; }
  }
`

/** Kader voor de openbare pagina's (voorwaarden, privacy, terugbetaling, contact): geen login nodig */
export default function OpenbarePagina({ titel, children, metVersie = true }: { titel: string; children: ReactNode; metVersie?: boolean }) {
  return (
    <>
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <header className="op-kop">
        <a href="https://ozvoltelektro.nl">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-wit.png?v=3" alt="Ozvolt Elektrotechniek" />
        </a>
      </header>
      <main className="op-main">
        <article className="op-doc">
          <h1>{titel}</h1>
          {metVersie ? <p className="op-versie">Versie: {VERSIE_TEKSTEN}</p> : <div style={{ height: 14 }} />}
          {children}
        </article>
      </main>
      <BedrijfFooter />
    </>
  )
}

export function openbareMetadata(titel: string, description: string) {
  return {
    title: { absolute: `${titel} — Ozvolt Elektrotechniek` },
    description,
    robots: { index: true, follow: true },
    manifest: null,
    appleWebApp: null,
    other: { 'apple-mobile-web-app-capable': '' }, // leeg = geen tag (root-layout zet hem voor de CRM-app)
  }
}
