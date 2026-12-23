import { sql } from '@/lib/db'
import { leesBedrag } from '@/lib/bedrag'
import { fotoUrlGeldig } from '@/lib/thuisbatterij'
import { ALPHAESS_RENDERS } from '@/lib/alphaess-renders'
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
  await vulAlphaEssG3()
  await vulAlphaEssFotos()
  _ensured = true
}

/* ---------- AlphaESS SMILE-G3 (eenmalig) ----------
   Specificaties uit de datasheet "SMILE-G3-T4/T5/T6/T8/T10 Home Series" die Ahmet in december 2026
   aanleverde. Inkoopprijzen T10 en BAT-9.3S van Ahmet (Apex, december 2026); verkoopprijzen zijn het
   voorstel uit de offerteopdracht en zijn in de productlijst aan te passen. Bestaande producten
   worden alleen aangevuld waar een veld nog leeg is. */

const G3_BRON = 'AlphaESS datasheet SMILE-G3-T4/T5/T6/T8/T10 Home Series (ontvangen december 2026)'
const G3_OMVORMER_SPECS = (kw: number, pv: number) => ({
  vermogen_kw: String(kw), fasen: '3-fase', max_pv_kwp: String(pv), mppt: '3', noodstroom_kw: String(kw),
  rendement_pct: '97,6', gewicht_kg: '26,7', afmetingen: '610 × 416 × 212,5', ip_klasse: 'IP65',
  communicatie: 'Ethernet, wifi, Modbus, API',
})
const G3_OMVORMERS = [
  { sleutel: 'alphaess-smile-g3-t4', kw: 4, pv: 8 },
  { sleutel: 'alphaess-smile-g3-t5', kw: 5, pv: 10 },
  { sleutel: 'alphaess-smile-g3-t6', kw: 6, pv: 12 },
  { sleutel: 'alphaess-smile-g3-t8', kw: 8, pv: 16 },
  { sleutel: 'alphaess-smile-g3-t10', kw: 10, pv: 20, inkoop: 1190, verkoop: 1900, actief: true },
]
const G3_BAT_93_SPECS = {
  bruikbaar_kwh: '9,3', celtype: 'LFP (LiFePO4)', cycli: '10.000 (onder specifieke testcondities)', ontlaaddiepte_pct: '100',
  max_modules: '12', gewicht_kg: '81', afmetingen: '610 × 634 × 210', ip_klasse: 'IP65', temperatuur: '−20 tot 50 °C',
}
const G3_MODULES = [
  { sleutel: 'alphaess-smile-g3-bat-3.8s', model: 'SMILE-G3-BAT-3.8S', kwh: 3.8, specs: {
    bruikbaar_kwh: '3,65', celtype: 'LFP (LiFePO4)', cycli: '10.000 (onder specifieke testcondities)', ontlaaddiepte_pct: '95',
    max_modules: '12', gewicht_kg: '39,2', afmetingen: '610 × 435 × 212,5', ip_klasse: 'IP21', temperatuur: '−10 tot 50 °C' } },
  { sleutel: 'alphaess-smile-g3-bat-4.5s', model: 'SMILE-G3-BAT-4.5S', kwh: 4.56, specs: {
    bruikbaar_kwh: '4,56', celtype: 'LFP (LiFePO4)', cycli: '10.000 (onder specifieke testcondities)', ontlaaddiepte_pct: '100',
    max_modules: '6', gewicht_kg: '53', afmetingen: '610 × 435 × 212,5', ip_klasse: 'IP65', temperatuur: '−20 tot 50 °C' } },
]

async function vulAlphaEssG3(): Promise<void> {
  const gedaan = await sql`SELECT 1 FROM producten_markeringen WHERE sleutel = 'alphaess_g3_v1'`
  if (gedaan.length > 0) return
  for (const o of G3_OMVORMERS) {
    const model = `SMILE-G3-T${o.kw}`
    await sql`
      INSERT INTO producten (categorie, merk, model, omschrijving, omvormer_geintegreerd, inkoopprijs_ex, verkoopprijs_ex, btw_pct,
                             garantie_jaren, actief, specs, datasheet_bron, seed_sleutel)
      VALUES ('omvormer', 'AlphaESS', ${model}, ${`AlphaESS ${model} hybride omvormer, ${o.kw} kW, 3-fase`}, NULL,
              ${o.inkoop ?? null}, ${o.verkoop ?? null}, 21, 10, ${!!o.actief},
              ${JSON.stringify(G3_OMVORMER_SPECS(o.kw, o.pv))}::jsonb, ${G3_BRON}, ${o.sleutel})
      ON CONFLICT (seed_sleutel) DO NOTHING
    `
  }
  for (const m of G3_MODULES) {
    await sql`
      INSERT INTO producten (categorie, merk, model, omschrijving, capaciteit_kwh, omvormer_geintegreerd, btw_pct, garantie_jaren,
                             actief, specs, datasheet_bron, seed_sleutel)
      VALUES ('thuisbatterij', 'AlphaESS', ${m.model}, ${`AlphaESS ${m.model} batterijmodule ${String(m.kwh).replace('.', ',')} kWh`},
              ${m.kwh}, FALSE, 21, 10, FALSE, ${JSON.stringify(m.specs)}::jsonb, ${G3_BRON}, ${m.sleutel})
      ON CONFLICT (seed_sleutel) DO NOTHING
    `
  }
  // De 9,3 kWh-module stond al in de startlijst als "Smile G3": alleen lege velden aanvullen
  const bij = await sql`
    UPDATE producten SET
      model = CASE WHEN model = 'Smile G3' THEN 'SMILE-G3-BAT-9.3S' ELSE model END,
      omschrijving = CASE WHEN omschrijving IS NULL OR omschrijving = 'AlphaESS Smile G3 — 9,3 kWh'
                          THEN 'AlphaESS SMILE-G3-BAT-9.3S batterijmodule 9,3 kWh' ELSE omschrijving END,
      capaciteit_kwh = COALESCE(capaciteit_kwh, 9.3),
      omvormer_geintegreerd = COALESCE(omvormer_geintegreerd, FALSE),
      inkoopprijs_ex = COALESCE(inkoopprijs_ex, 1550),
      verkoopprijs_ex = COALESCE(verkoopprijs_ex, 2000),
      garantie_jaren = COALESCE(garantie_jaren, 10),
      specs = CASE WHEN specs IS NULL OR specs = '{}'::jsonb THEN ${JSON.stringify(G3_BAT_93_SPECS)}::jsonb ELSE specs END,
      datasheet_bron = COALESCE(datasheet_bron, ${G3_BRON}),
      bijgewerkt_op = NOW()
    WHERE seed_sleutel = 'alphaess-smile-g3'
    RETURNING id
  `
  if (bij.length === 0) {
    await sql`
      INSERT INTO producten (categorie, merk, model, omschrijving, capaciteit_kwh, omvormer_geintegreerd, inkoopprijs_ex, verkoopprijs_ex,
                             btw_pct, garantie_jaren, actief, specs, datasheet_bron, seed_sleutel)
      VALUES ('thuisbatterij', 'AlphaESS', 'SMILE-G3-BAT-9.3S', 'AlphaESS SMILE-G3-BAT-9.3S batterijmodule 9,3 kWh', 9.3, FALSE, 1550, 2000,
              21, 10, TRUE, ${JSON.stringify(G3_BAT_93_SPECS)}::jsonb, ${G3_BRON}, 'alphaess-smile-g3')
      ON CONFLICT (seed_sleutel) DO NOTHING
    `
  }
  // Installatiepakket: verkoopprijs uit de offerteopdracht als die nog leeg is
  await sql`UPDATE producten SET verkoopprijs_ex = COALESCE(verkoopprijs_ex, 1700), bijgewerkt_op = NOW()
            WHERE seed_sleutel = 'installatiepakket-thuisbatterij'`
  await sql`INSERT INTO producten_markeringen (sleutel) VALUES ('alphaess_g3_v1') ON CONFLICT DO NOTHING`
}

/**
 * Officiële AlphaESS-renders (public/producten/alphaess) als productfoto, alleen als er nog
 * geen foto is. Eenmalig (markering); een zelf geüploade foto gaat altijd voor.
 */
async function vulAlphaEssFotos(): Promise<void> {
  const gedaan = await sql`SELECT 1 FROM producten_markeringen WHERE sleutel = 'alphaess_g3_fotos_v1'`
  if (gedaan.length > 0) return
  const fotos: [string, string, string][] = [
    ['alphaess-smile-g3-t10', ALPHAESS_RENDERS.t10, 'AlphaESS SMILE-G3-T10 omvormer met batterijmodule'],
    ['alphaess-smile-g3', ALPHAESS_RENDERS.bat93, 'AlphaESS SMILE-G3-BAT-9.3S batterijmodule'],
  ]
  for (const [seed, url, alt] of fotos) {
    await sql`UPDATE producten SET foto_url = ${url}, foto_alt = ${alt}, bijgewerkt_op = NOW()
              WHERE seed_sleutel = ${seed} AND COALESCE(foto_url, '') = ''`
  }
  await sql`INSERT INTO producten_markeringen (sleutel) VALUES ('alphaess_g3_fotos_v1') ON CONFLICT DO NOTHING`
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
    // Nederlandse notatie: 1.234,56 / 1234,56 / 1234.56 / € 1.234,56 (zie lib/bedrag.ts)
    const r = leesBedrag(v, { naam })
    if (!r.ok) return r.fout
    return r.leeg ? null : rond2(r.waarde)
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
  if (fotoUrl && !fotoUrlGeldig(fotoUrl)) return { fout: 'Ongeldige foto-link' }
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
