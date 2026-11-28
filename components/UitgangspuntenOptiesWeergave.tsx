import { formatEuro } from '@/lib/utils'
import { meerprijsInclBtw, tekstBlokken, type UoItem } from '@/lib/uitgangspunten'

// Klantweergave van "Uitgangspunten & opties" in de stijl van het offertedocument
// (zelfde koppen, tabel en lijnen als de regeltabel). Eigen, met uo- geprefixte CSS,
// zodat het er op de publieke offertepagina en in het klantportaal hetzelfde uitziet.
// Het offertedocument toont ze per hoofdstuk: uitgangspunten bij "Uw situatie", opties bij
// "Uw investering" (toon="uitgangspunten" / "opties"; de kop zet het document dan zelf).
// Zonder `toon` staan beide onder elkaar met een eigen kopje. Leeg = niets tonen.

const CSS = `
  .uo-blok { margin-bottom: 32px; }
  .uo-blok.uo-los { margin-bottom: 0; }
  .uo-sec { font-size: 10px; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: #94a3b8; margin: 0 0 12px; }
  .uo-wrap { border: 1px solid #E3E8EE; border-radius: 20px; background: #fff; overflow: hidden; }
  .uo-tbl { width: 100%; border-collapse: collapse; font-size: 13px; }
  .uo-tbl thead tr { background: #F4F6F9; border-bottom: 1px solid #E3E8EE; }
  .uo-tbl thead th { padding: 12px 24px; text-align: left; font-family: var(--font-mono), 'JetBrains Mono', ui-monospace, monospace; font-size: 10px; font-weight: 500; letter-spacing: .16em; text-transform: uppercase; color: #52708E; white-space: nowrap; }
  .uo-tbl thead th.uo-r { text-align: right; }
  .uo-tbl tbody tr { border-bottom: 1px solid #E3E8EE; }
  .uo-tbl tbody tr:last-child { border-bottom: none; }
  .uo-tbl tbody td { padding: 18px 24px; vertical-align: top; }
  .uo-prijs { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; width: 1%; }
  .uo-prijs-excl { font-weight: 600; font-size: 16px; color: #1C2A44; }
  .uo-prijs-klein { font-size: 13px; color: #52708E; margin-top: 3px; line-height: 1.5; }
  .uo-rij { padding: 18px 24px; border-bottom: 1px solid #E3E8EE; }
  .uo-rij:last-child { border-bottom: none; }
  .uo-titel { font-weight: 600; font-size: 16px; color: #1C2A44; }
  .uo-label { display: inline-block; font-family: var(--font-mono), 'JetBrains Mono', ui-monospace, monospace; font-size: 10px; font-weight: 500; letter-spacing: .14em; text-transform: uppercase; color: #1C2A44; background: #F4F6F9; border: 1px solid #E3E8EE; border-radius: 999px; padding: 2px 9px; margin-bottom: 6px; }
  .uo-tekst { font-size: 15px; color: #52708E; line-height: 1.6; }
  .uo-titel + .uo-tekst { margin-top: 3px; }
  .uo-tekst p { margin: 0; white-space: pre-wrap; }
  .uo-tekst p + p, .uo-tekst p + ul, .uo-tekst ul + p, .uo-tekst ul + ul { margin-top: 6px; }
  .uo-tekst ul { list-style: none; margin: 0; padding: 0; }
  .uo-tekst li { position: relative; padding-left: 14px; line-height: 1.5; margin: 2px 0; }
  .uo-tekst li::before { content: ''; position: absolute; left: 2px; top: .62em; width: 5px; height: 5px; border-radius: 50%; background: #3E8EDE; }
  .uo-mobiel-prijs { display: none; }
  @media (max-width: 600px) {
    .uo-rij, .uo-tbl tbody td { padding: 18px 20px; }
    .uo-tbl thead th.uo-r, .uo-tbl td.uo-prijs { display: none; }
    .uo-mobiel-prijs { display: block; margin-top: 8px; font-variant-numeric: tabular-nums; }
  }
`

function Tekst({ tekst }: { tekst: string }) {
  const blokken = tekstBlokken(tekst)
  if (blokken.length === 0) return null
  return (
    <div className="uo-tekst">
      {blokken.map((b, j) =>
        b.type === 'lijst'
          ? <ul key={j}>{b.items.map((t, k) => <li key={k}>{t}</li>)}</ul>
          : <p key={j}>{b.regels.join('\n')}</p>
      )}
    </div>
  )
}

function Meerprijs({ item, btwPct }: { item: UoItem; btwPct: number }) {
  if (item.meerprijs === null) return <div className="uo-prijs-klein">Op aanvraag</div>
  return (
    <>
      <div className="uo-prijs-excl">{formatEuro(item.meerprijs)} excl. btw</div>
      <div className="uo-prijs-klein">{formatEuro(meerprijsInclBtw(item.meerprijs, btwPct))} incl. btw</div>
      <div className="uo-prijs-klein" style={{ marginTop: 0 }}>Niet in het totaal</div>
    </>
  )
}

export default function UitgangspuntenOptiesWeergave({ items, btwPct, toon }: {
  items: UoItem[]
  btwPct: number
  /** Alleen dit deel tonen, zonder eigen kopje (het hoofdstuk in het document is dan de kop) */
  toon?: 'opties' | 'uitgangspunten'
}) {
  const opties = toon === 'uitgangspunten' ? [] : items.filter(i => i.soort === 'optie')
  const uitgangspunten = toon === 'opties' ? [] : items.filter(i => i.soort !== 'optie')
  const blok = toon ? 'uo-blok uo-los' : 'uo-blok'
  if (opties.length === 0 && uitgangspunten.length === 0) return null
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />

      {opties.length > 0 && (
        <div className={blok}>
          {!toon && <div className="uo-sec">Opties</div>}
          <div className="uo-wrap">
            <table className="uo-tbl">
              <thead>
                <tr>
                  <th>Optie</th>
                  <th className="uo-r">Meerprijs</th>
                </tr>
              </thead>
              <tbody>
                {opties.map((item, i) => (
                  <tr key={i}>
                    <td>
                      <div><span className="uo-label">Optie</span></div>
                      {item.titel && <div className="uo-titel">{item.titel}</div>}
                      <Tekst tekst={item.tekst} />
                      <div className="uo-mobiel-prijs"><Meerprijs item={item} btwPct={btwPct} /></div>
                    </td>
                    <td className="uo-prijs"><Meerprijs item={item} btwPct={btwPct} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {uitgangspunten.length > 0 && (
        <div className={blok}>
          {!toon && <div className="uo-sec">Uitgangspunten</div>}
          <div className="uo-wrap">
            {uitgangspunten.map((item, i) => (
              <div key={i} className="uo-rij">
                {item.titel && <div className="uo-titel">{item.titel}</div>}
                <Tekst tekst={item.tekst} />
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  )
}
