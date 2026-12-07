import { sql } from '@/lib/db'
import { CATEGORIE_WAARDEN, type ProductCategorie } from '@/lib/producten-shared'
import { leesSpecs } from '@/lib/thuisbatterij'

export * from '@/lib/producten-shared'

const rond2 = (n: number) => Math.round(n * 100) / 100

/* ---------- Database ---------- */

type SeedProduct = { sleutel: string; categorie: ProductCategorie; merk: string; model: string; variant?: string; capaciteit_kwh?: number; omschrijving?: string }

// Startlijst zonder prijzen; prijzen en overige specificaties vult Ahmet zelf in.
const STARTPRODUCTEN: SeedProduct[] = [
  { sleutel: 'foxess-avocado-10', categorie: 'thuisbatterij', merk: 'FoxESS', model: 'Avocado 10', capaciteit_kwh: 10.24 },
  { sleutel: 'foxess-cq7', categorie: 'thuisbatterij', merk: 'FoxESS', model: 'CQ7', capaciteit_kwh: 21 },
  { sleutel: 'alphaess-smile-g3', categorie: 'thuisbatterij', merk: 'AlphaESS', model: 'Smile G3', capaciteit_kwh: 9.3 },
  { sleutel: 'tesla-powerwall-3-1f', categorie: 'thuisbatterij', merk: 'Tesla', model: 'Powerwall 3', variant: '1-fase' },
  { sleutel: 'tesla-powerwall-3-3f', categorie: 'thuisbatterij', merk: 'Tesla', model: 'Powerwall 3', variant: '3-fase' },
  { sleutel: 'sigenergy-sigenstor', categorie: 'thuisbatterij', merk: 'Sigenergy', model: 'SigenStor', capaciteit_kwh: 18 },
  { sleutel: 'installatiepakket-thuisbatterij', categorie: 'installatiepakket', merk: 'Ozvolt', model: 'Installatiepakket thuisbatterij', omschrijving: 'Installatiepakket thuisbatterij: montage, bekabeling, groep, inregelen' },
]

let _ensured = false
export async function ensureProductenTabel(): Promise<void> {
  if (_ensured) return
  await sql`
    CREATE TABLE IF NOT EXISTS producten (
      id SERIAL PRIMARY KEY,
      categorie TEXT NOT NULL DEFAULT 'overig',
      merk TEXT NOT NULL DEFAULT '',
      model TEXT NOT NULL DEFAULT '',
      omschrijving TEXT,
      variant TEXT,
      capaciteit_kwh NUMERIC(8,2),
      omvormer_geintegreerd BOOLEAN,
      leverancier TEXT,
      inkoopprijs_ex NUMERIC(12,2),
      verkoopprijs_ex NUMERIC(12,2),
      btw_pct INTEGER NOT NULL DEFAULT 21,
      garantie_jaren INTEGER,
      actief BOOLEAN NOT NULL DEFAULT TRUE,
      notities_intern TEXT,
      seed_sleutel TEXT UNIQUE,
      aangemaakt_op TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      bijgewerkt_op TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
  // Specificaties (uit de officiële datasheet), productfoto en bron voor de thuisbatterij-offerte
  await sql`ALTER TABLE producten ADD COLUMN IF NOT EXISTS specs JSONB NOT NULL DEFAULT '{}'::jsonb`
  await sql`ALTER TABLE producten ADD COLUMN IF NOT EXISTS foto_url TEXT`
  await sql`ALTER TABLE producten ADD COLUMN IF NOT EXISTS foto_alt TEXT`
  await sql`ALTER TABLE producten ADD COLUMN IF NOT EXISTS datasheet_bron TEXT`
  // Eenmalige startlijst: na de eerste keer staat er een markering, zodat een
  // later verwijderd startproduct niet terugkomt. ON CONFLICT voorkomt dubbelen.
  await sql`CREATE TABLE IF NOT EXISTS producten_markeringen (sleutel TEXT PRIMARY KEY, op TIMESTAMPTZ NOT NULL DEFAULT NOW())`
  const gedaan = await sql`SELECT 1 FROM producten_markeringen WHERE sleutel = 'startlijst_v1'`
  if (gedaan.length === 0) {
    for (const p of STARTPRODUCTEN) {
      const omschrijving = p.omschrijving
        ?? [p.merk, p.model, p.variant].filter(Boolean).join(' ') + (p.capaciteit_kwh ? ` — ${String(p.capaciteit_kwh).replace('.', ',')} kWh` : '')
      await sql`
        INSERT INTO producten (categorie, merk, model, variant, capaciteit_kwh, omschrijving, btw_pct, actief, seed_sleutel)
        VALUES (${p.categorie}, ${p.merk}, ${p.model}, ${p.variant ?? null}, ${p.capaciteit_kwh ?? null},
                ${omschrijving}, 21, TRUE, ${p.sleutel})
        ON CONFLICT (seed_sleutel) DO NOTHING
      `
    }
    await sql`INSERT INTO producten_markeringen (sleutel) VALUES ('startlijst_v1') ON CONFLICT DO NOTHING`
  }
  _ensured = true
}

/** Alle producten (ruwe rijen) met in_offerte-vlag. */
export async function alleProducten(opts: { alleenActief?: boolean } = {}): Promise<any[]> {
  await ensureProductenTabel()
  const alleenActief = !!opts.alleenActief
  const rows = await sql`
    SELECT p.*,
           EXISTS (SELECT 1 FROM offertes o WHERE jsonb_typeof(o.regels) = 'array'
                   AND o.regels @> jsonb_build_array(jsonb_build_object('product_id', p.id))) AS in_offerte
    FROM producten p
    WHERE ${alleenActief}::boolean = FALSE OR p.actief = TRUE
    ORDER BY p.categorie, p.merk, p.model, p.variant NULLS FIRST, p.id
  `.catch(async err => {
    // Zonder offerte-check (bv. als regels geen jsonb is): nooit hard verwijderen toestaan
    console.error('[producten] in_offerte-check mislukt:', err?.code ?? err)
    return sql`
      SELECT p.*, TRUE AS in_offerte FROM producten p
      WHERE ${alleenActief}::boolean = FALSE OR p.actief = TRUE
      ORDER BY p.categorie, p.merk, p.model, p.variant NULLS FIRST, p.id
    `
  })
  return rows as any[]
}

export async function productInOfferte(id: number): Promise<boolean> {
  const rows = await sql`
    SELECT 1 FROM offertes WHERE jsonb_typeof(regels) = 'array'
      AND regels @> jsonb_build_array(jsonb_build_object('product_id', ${id}::int)) LIMIT 1
  `
  return rows.length > 0
}

/** Invoer van het formulier controleren; geeft { fout } of de schone waarden. */
export function leesProductInvoer(body: any): { fout: string } | { waarden: Record<string, any> } {
  const tekst = (v: unknown, max = 500) => {
    const s = typeof v === 'string' ? v.trim().slice(0, max) : ''
    return s || null
  }
  const categorie = String(body?.categorie ?? '')
  if (!CATEGORIE_WAARDEN.includes(categorie)) return { fout: 'Kies een geldige categorie' }
  const merk = tekst(body?.merk, 100) ?? ''
  const model = tekst(body?.model, 150)
  if (!model) return { fout: 'Model / naam is verplicht' }
  const bedrag = (v: unknown, naam: string): number | null | string => {
    if (v === null || v === undefined || String(v).trim() === '') return null
    const n = Number(String(v).replace(',', '.'))
    if (!Number.isFinite(n) || n < 0) return `${naam} is geen geldig bedrag`
    return rond2(n)
  }
  const inkoop = bedrag(body?.inkoopprijs_ex, 'Inkoopprijs')
  if (typeof inkoop === 'string') return { fout: inkoop }
  const verkoop = bedrag(body?.verkoopprijs_ex, 'Verkoopprijs')
  if (typeof verkoop === 'string') return { fout: verkoop }
  const kwh = bedrag(body?.capaciteit_kwh, 'Capaciteit')
  if (typeof kwh === 'string') return { fout: kwh }
  const btw = Number(body?.btw_pct ?? 21)
  if (![0, 9, 21].includes(btw)) return { fout: 'Btw moet 0, 9 of 21% zijn' }
  const garantieRaw = body?.garantie_jaren
  const garantie = garantieRaw === null || garantieRaw === undefined || String(garantieRaw).trim() === '' ? null : parseInt(String(garantieRaw))
  if (garantie !== null && (!Number.isFinite(garantie) || garantie < 0 || garantie > 50)) return { fout: 'Garantie (jaren) is ongeldig' }
  const fotoUrl = tekst(body?.foto_url, 1000)
  if (fotoUrl && !/^https:\/\//i.test(fotoUrl)) return { fout: 'Ongeldige foto-link' }
  const og = body?.omvormer_geintegreerd
  return {
    waarden: {
      categorie, merk, model,
      omschrijving: tekst(body?.omschrijving, 2000),
      variant: tekst(body?.variant, 100),
      capaciteit_kwh: kwh,
      omvormer_geintegreerd: og === true || og === 'ja' ? true : og === false || og === 'nee' ? false : null,
      leverancier: tekst(body?.leverancier, 150),
      inkoopprijs_ex: inkoop,
      verkoopprijs_ex: verkoop,
      btw_pct: btw,
      garantie_jaren: garantie,
      actief: body?.actief !== false,
      notities_intern: tekst(body?.notities_intern, 2000),
      specs: leesSpecs(body?.specs),
      foto_url: fotoUrl,
      foto_alt: fotoUrl ? tekst(body?.foto_alt, 200) : null,
      datasheet_bron: tekst(body?.datasheet_bron, 200),
    },
  }
}
