import { sql, berekenTotalen } from '@/lib/db'
import { datumSleutel, vandaagSleutel } from '@/lib/tijd'

/* ============================================================
   Eén definitie van "gefactureerd" (omzet op factuurdatum) voor:
   - Vandaag, kaart Geld deze maand (lib/geld-maand.ts)
   - /fiscaal, kwartaalcontrole CRM tegen Moneybird (lib/boekhouding-controle.ts)
   - de bot-API /api/bot/fiscaal (btw per kwartaal)

   Telt mee: definitieve facturen (status niet 'concept' of 'vervallen') met een
   echt factuurnummer. Creditnota's tellen negatief mee (hun regels zijn negatief).
   Telt niet mee: vervallen, concepten, TEST-/DEMO-nummers, demo-facturen en
   facturen van demo-klanten.

   Bewust zonder ensure-functies of DDL: de bot-API maakt niets aan. Kolommen die pas later
   zijn toegevoegd (is_demo, soort, moneybird_*) lezen we via to_jsonb, zodat een
   ontbrekende kolom niet tot een fout leidt.
   ============================================================ */

export type OmzetFactuur = {
  id: number
  factuurnummer: string
  status: string
  soort: string | null
  /** 'JJJJ-MM-DD' (NL-kalenderdag) */
  factuurdatum: string
  regels: unknown
  btw_pct: number | string | null
  moneybird_id: string | null
  moneybird_sync_fout: string | null
  klant_naam: string
}

export function parseRegels(raw: unknown): any[] {
  if (Array.isArray(raw)) return raw
  if (typeof raw === 'string') { try { const p = JSON.parse(raw); if (Array.isArray(p)) return p } catch {} }
  return []
}

export const rond2 = (n: number) => Math.round(n * 100) / 100

/** Bedragen van één factuur (ex btw, btw, incl. btw), zoals op de factuur zelf. */
export function factuurBedragen(f: { regels: unknown; btw_pct?: number | string | null }) {
  return berekenTotalen(parseRegels(f.regels), 0, Number(f.btw_pct ?? 21))
}

/**
 * Definitieve facturen met factuurdatum in [van, tot) — beide 'JJJJ-MM-DD'.
 * Dé bron voor omzet in het CRM; zie de toelichting bovenaan.
 */
export async function omzetFacturen(van: string, tot: string): Promise<OmzetFactuur[]> {
  const rows = await sql`
    SELECT f.id, f.factuurnummer, f.status, to_jsonb(f) ->> 'soort' AS soort,
           to_char(f.factuurdatum, 'YYYY-MM-DD') AS factuurdatum, f.regels, f.btw_pct,
           to_jsonb(f) ->> 'moneybird_id' AS moneybird_id,
           to_jsonb(f) ->> 'moneybird_sync_fout' AS moneybird_sync_fout,
           k.naam AS klant_naam
    FROM facturen f JOIN klanten k ON k.id = f.klant_id
    WHERE f.factuurdatum >= ${van}::date AND f.factuurdatum < ${tot}::date
      AND NOT COALESCE((to_jsonb(f) ->> 'is_demo')::boolean, FALSE)
      AND NOT COALESCE((to_jsonb(k) ->> 'is_demo')::boolean, FALSE)
      AND f.factuurnummer IS NOT NULL AND f.factuurnummer !~ '^(TEST|DEMO)-'
      AND f.status NOT IN ('concept', 'vervallen')
    ORDER BY f.factuurdatum DESC, f.id DESC
  `
  return rows as OmzetFactuur[]
}

export type OmzetTotaal = { omzet: number; btw: number; inclBtw: number; aantal: number }

/** Telt omzet (ex btw), btw en incl. btw op over een lijst facturen (uit omzetFacturen). */
export function telOmzet(facturen: Pick<OmzetFactuur, 'regels' | 'btw_pct'>[]): OmzetTotaal {
  const t: OmzetTotaal = { omzet: 0, btw: 0, inclBtw: 0, aantal: 0 }
  for (const f of facturen) {
    const b = factuurBedragen(f)
    t.omzet += b.naTotaal
    t.btw += b.btw
    t.inclBtw += b.inclBtw
    t.aantal++
  }
  return { omzet: rond2(t.omzet), btw: rond2(t.btw), inclBtw: rond2(t.inclBtw), aantal: t.aantal }
}

/** Kwartaal (1-4) van een 'JJJJ-MM-DD'; 0 bij een ongeldige datum. */
export function kwartaalVan(datum: unknown): number {
  const s = typeof datum === 'string' && /^\d{4}-\d{2}/.test(datum) ? datum : datumSleutel(datum as any)
  const m = Number(String(s).slice(5, 7))
  return m >= 1 && m <= 12 ? Math.floor((m - 1) / 3) + 1 : 0
}

/* ── Maanden (NL-kalender) ──────────────────────────────────────────────── */

export type Maand = { jaar: number; maand: number; van: string; tot: string }

/** Maand als { van, tot } (tot = eerste dag van de volgende maand). maand is 1-12, mag over- of onderlopen. */
export function maandBereik(jaar: number, maand: number): Maand {
  const d = new Date(Date.UTC(jaar, maand - 1, 1))
  const j = d.getUTCFullYear(), m = d.getUTCMonth() + 1
  const v = new Date(Date.UTC(j, m, 1))
  const twee = (n: number) => String(n).padStart(2, '0')
  return { jaar: j, maand: m, van: `${j}-${twee(m)}-01`, tot: `${v.getUTCFullYear()}-${twee(v.getUTCMonth() + 1)}-01` }
}

/** De huidige maand in Nederland (via lib/tijd.ts). */
export function huidigeMaandNL(nu: Date = new Date()): Maand {
  const s = vandaagSleutel(nu)
  return maandBereik(Number(s.slice(0, 4)), Number(s.slice(5, 7)))
}

/** Gefactureerd (ex btw) in één maand, volgens de gedeelde definitie. */
export async function gefactureerdInMaand(m: Pick<Maand, 'van' | 'tot'>): Promise<OmzetTotaal> {
  return telOmzet(await omzetFacturen(m.van, m.tot))
}
