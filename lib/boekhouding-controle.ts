import { sql, berekenTotalen } from '@/lib/db'
import { mbLijst } from '@/lib/moneybird'
import { crmStatusVoor, num } from '@/lib/bot-moneybird'
import { ensureFactuurKolommen } from '@/lib/facturen'

/* ============================================================
   Sluit de boekhouding aan? CRM-facturen tegen Moneybird.

   - syncStatus(jaar): wat ontbreekt in Moneybird, wat staat alleen daar,
     en waar verschillen status of bedrag (zelfde logica als de bot-route
     /api/bot/moneybird/sync-status).
   - De nachtelijke cron bewaart het resultaat (boekhouding_controle);
     het dashboard toont de kaart "Boekhouding sluit niet aan" daaruit,
     plus een live telling van facturen die (nog) niet in Moneybird staan.
   - kwartaalControle(jaar): omzet en btw per kwartaal, CRM tegen Moneybird,
     voor de btw-aangifte (/fiscaal).
   Test-/demo-, concept- en vervallen facturen tellen nergens mee.
   ============================================================ */

const rond = (n: number) => Math.round(n * 100) / 100
const datumStr = (d: unknown) => {
  if (!d) return null
  const dt = d instanceof Date ? d : new Date(String(d))
  return Number.isFinite(dt.getTime()) ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam' }).format(dt) : null
}
const parseRegels = (raw: unknown): any[] => {
  if (Array.isArray(raw)) return raw
  if (typeof raw === 'string') { try { const p = JSON.parse(raw); if (Array.isArray(p)) return p } catch {} }
  return []
}

export type SyncVerschillen = {
  jaar: number
  crm_facturen: number
  moneybird_facturen: number
  gekoppeld: number
  niet_in_moneybird: { id: number; factuurnummer: string; status: string; klant_naam: string; fout?: string | null }[]
  gekoppeld_maar_niet_gevonden: { id: number; factuurnummer: string }[]
  status_verschillen: { id: number; factuurnummer: string; crm_status: string; moneybird_status: string }[]
  bedrag_verschillen: { id: number; factuurnummer: string; crm_incl_btw: number; moneybird_incl_btw: number }[]
  alleen_in_moneybird: { moneybird_id: string; factuurnummer: string | null; referentie: string | null; klant: string; factuurdatum: string | null; status: string; totaal_incl_btw: number }[]
}

function contactNaam(c: any): string {
  return c?.company_name || [c?.firstname, c?.lastname].filter(Boolean).join(' ') || 'Onbekend'
}

/** CRM-facturen die in Moneybird horen: definitief, niet vervallen, geen test/demo */
async function crmFacturenVoorJaar(jaar: number) {
  await ensureFactuurKolommen()
  return sql`
    SELECT f.id, f.factuurnummer, f.status, f.soort, f.factuurdatum, f.regels, f.btw_pct, f.moneybird_id,
           f.moneybird_sync_fout, k.naam AS klant_naam
    FROM facturen f JOIN klanten k ON k.id = f.klant_id
    WHERE EXTRACT(YEAR FROM f.factuurdatum) = ${jaar}
      AND NOT f.is_demo AND NOT COALESCE(k.is_demo, FALSE)
      AND f.factuurnummer IS NOT NULL AND f.factuurnummer !~ '^(TEST|DEMO)-'
      AND f.status NOT IN ('concept', 'vervallen')
    ORDER BY f.factuurdatum DESC, f.id DESC
  `
}

export async function syncStatus(jaar: number): Promise<SyncVerschillen> {
  const crmRows = await crmFacturenVoorJaar(jaar)
  const mb = await mbLijst<any>(`/sales_invoices?filter=period:${jaar}0101..${jaar}1231`, 10)
  const mbPerId = new Map(mb.map(f => [String(f.id), f]))

  const crm = crmRows.map((f: any) => ({
    id: f.id as number, factuurnummer: f.factuurnummer as string, status: f.status as string,
    klant_naam: f.klant_naam as string, moneybird_id: f.moneybird_id ? String(f.moneybird_id) : null,
    fout: f.moneybird_sync_fout ?? null,
    totaal_incl_btw: rond(berekenTotalen(parseRegels(f.regels), 0, Number(f.btw_pct ?? 21)).inclBtw),
  }))

  const gekoppeld = crm.filter(f => f.moneybird_id)
  const res: SyncVerschillen = {
    jaar,
    crm_facturen: crm.length,
    moneybird_facturen: mb.length,
    gekoppeld: gekoppeld.length,
    niet_in_moneybird: crm.filter(f => !f.moneybird_id).map(f => ({ id: f.id, factuurnummer: f.factuurnummer, status: f.status, klant_naam: f.klant_naam, fout: f.fout })),
    gekoppeld_maar_niet_gevonden: [],
    status_verschillen: [],
    bedrag_verschillen: [],
    alleen_in_moneybird: [],
  }

  for (const f of gekoppeld) {
    const m = mbPerId.get(f.moneybird_id!)
    if (!m) { res.gekoppeld_maar_niet_gevonden.push({ id: f.id, factuurnummer: f.factuurnummer }); continue }
    const verwacht = crmStatusVoor(m.state)
    // 'te laat' tegen 'verstuurd' is geen boekhoudverschil (beide open)
    const open = (s: string | null) => s === 'verstuurd' || s === 'te_laat' || s === 'terug_te_betalen'
    if (verwacht && verwacht !== f.status && !(open(verwacht) && open(f.status))) {
      res.status_verschillen.push({ id: f.id, factuurnummer: f.factuurnummer, crm_status: f.status, moneybird_status: m.state })
    }
    const mbIncl = rond(num(m.total_price_incl_tax))
    if (Math.abs(mbIncl - f.totaal_incl_btw) > 0.01) {
      res.bedrag_verschillen.push({ id: f.id, factuurnummer: f.factuurnummer, crm_incl_btw: f.totaal_incl_btw, moneybird_incl_btw: mbIncl })
    }
  }

  const gekoppeldeIds = new Set(gekoppeld.map(f => f.moneybird_id))
  res.alleen_in_moneybird = mb
    .filter(m => !gekoppeldeIds.has(String(m.id)) && m.state !== 'draft')
    .map(m => ({
      moneybird_id: String(m.id), factuurnummer: m.invoice_id ?? null, referentie: m.reference || null,
      klant: contactNaam(m.contact), factuurdatum: m.invoice_date ?? null, status: m.state,
      totaal_incl_btw: rond(num(m.total_price_incl_tax)),
    }))
  return res
}

export function aantalVerschillen(v: Pick<SyncVerschillen, 'niet_in_moneybird' | 'status_verschillen' | 'alleen_in_moneybird' | 'bedrag_verschillen' | 'gekoppeld_maar_niet_gevonden'>): number {
  return v.niet_in_moneybird.length + v.status_verschillen.length + v.alleen_in_moneybird.length
    + v.bedrag_verschillen.length + v.gekoppeld_maar_niet_gevonden.length
}

/* ── Opslaan voor het dashboard ─────────────────────────────────────────── */

let _tabelOk = false
async function zorgVoorTabel() {
  if (_tabelOk) return
  await sql`
    CREATE TABLE IF NOT EXISTS boekhouding_controle (
      id              INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
      jaar            INTEGER NOT NULL,
      resultaat       JSONB NOT NULL,
      fout            TEXT,
      gecontroleerd_op TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
  _tabelOk = true
}

/** Controle uitvoeren (lopend jaar, in januari ook het vorige) en bewaren. Gooit niet. */
export async function voerBoekhoudControleUit(): Promise<{ verschillen: number; fout?: string }> {
  await zorgVoorTabel()
  const nu = new Date()
  const jaar = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam', year: 'numeric' }).format(nu))
  try {
    const huidig = await syncStatus(jaar)
    // In januari ook het vorige jaar meenemen (laatste facturen van december)
    if (nu.getMonth() === 0) {
      const vorig = await syncStatus(jaar - 1)
      for (const k of ['niet_in_moneybird', 'gekoppeld_maar_niet_gevonden', 'status_verschillen', 'bedrag_verschillen', 'alleen_in_moneybird'] as const) {
        (huidig[k] as any[]).push(...(vorig[k] as any[]))
      }
    }
    await sql`
      INSERT INTO boekhouding_controle (id, jaar, resultaat, fout, gecontroleerd_op)
      VALUES (1, ${jaar}, ${JSON.stringify(huidig)}::jsonb, NULL, NOW())
      ON CONFLICT (id) DO UPDATE SET jaar = EXCLUDED.jaar, resultaat = EXCLUDED.resultaat, fout = NULL, gecontroleerd_op = NOW()
    `
    return { verschillen: aantalVerschillen(huidig) }
  } catch (err) {
    const fout = err instanceof Error ? err.message : String(err)
    await sql`
      INSERT INTO boekhouding_controle (id, jaar, resultaat, fout, gecontroleerd_op)
      VALUES (1, ${jaar}, '{}'::jsonb, ${fout}, NOW())
      ON CONFLICT (id) DO UPDATE SET fout = EXCLUDED.fout, gecontroleerd_op = NOW()
    `.catch(() => {})
    return { verschillen: 0, fout }
  }
}

export type BoekhoudKaart = {
  items: { id: number | null; label: string; soort: string; moneybirdId?: string }[]
  aantal: number
  gecontroleerdOp: string | null
  fout: string | null
}

/**
 * Voor het dashboard: de bewaarde controle plus een live telling (alleen database) van definitieve
 * facturen die nog niet in Moneybird staan. Geen Moneybird-aanroep, dus snel.
 */
export async function boekhoudKaart(): Promise<BoekhoudKaart | null> {
  if (!process.env.MONEYBIRD_API_TOKEN || !process.env.MONEYBIRD_ADMIN_ID) return null
  try {
    await zorgVoorTabel()
    await ensureFactuurKolommen()
    const [opgeslagen, live] = await Promise.all([
      sql`SELECT resultaat, fout, gecontroleerd_op FROM boekhouding_controle WHERE id = 1`,
      sql`
        SELECT f.id, f.factuurnummer, f.moneybird_sync_fout FROM facturen f JOIN klanten k ON k.id = f.klant_id
        WHERE f.moneybird_id IS NULL AND NOT f.is_demo AND NOT COALESCE(k.is_demo, FALSE)
          AND f.factuurnummer IS NOT NULL AND f.factuurnummer !~ '^(TEST|DEMO)-'
          AND f.status NOT IN ('concept', 'vervallen')
          AND f.factuurdatum >= DATE_TRUNC('year', CURRENT_DATE) - INTERVAL '1 year'
        ORDER BY f.factuurdatum, f.id
        LIMIT 50
      `,
    ])
    const r: Partial<SyncVerschillen> = opgeslagen[0]?.resultaat ?? {}
    const items: BoekhoudKaart['items'] = []
    const gezien = new Set<number>()
    for (const f of live as any[]) {
      gezien.add(f.id)
      items.push({ id: f.id, label: `${f.factuurnummer} staat niet in Moneybird${f.moneybird_sync_fout ? ` (${String(f.moneybird_sync_fout).slice(0, 80)})` : ''}`, soort: 'niet_in_moneybird' })
    }
    for (const s of r.status_verschillen ?? []) {
      items.push({ id: s.id, label: `${s.factuurnummer}: CRM ${s.crm_status}, Moneybird ${s.moneybird_status}`, soort: 'status' })
    }
    for (const b of r.bedrag_verschillen ?? []) {
      items.push({ id: b.id, label: `${b.factuurnummer}: CRM € ${b.crm_incl_btw.toFixed(2)}, Moneybird € ${b.moneybird_incl_btw.toFixed(2)}`, soort: 'bedrag' })
    }
    for (const g of r.gekoppeld_maar_niet_gevonden ?? []) {
      if (!gezien.has(g.id)) items.push({ id: g.id, label: `${g.factuurnummer}: gekoppelde Moneybird-factuur niet gevonden`, soort: 'niet_gevonden' })
    }
    for (const m of r.alleen_in_moneybird ?? []) {
      items.push({ id: null, moneybirdId: m.moneybird_id, label: `Alleen in Moneybird: ${m.factuurnummer ?? m.moneybird_id}${m.referentie ? ` (ref. ${m.referentie})` : ''} · ${m.klant} · € ${m.totaal_incl_btw.toFixed(2)}`, soort: 'alleen_in_moneybird' })
    }
    return {
      items,
      aantal: items.length,
      gecontroleerdOp: opgeslagen[0]?.gecontroleerd_op ? new Date(opgeslagen[0].gecontroleerd_op).toISOString() : null,
      fout: opgeslagen[0]?.fout ?? null,
    }
  } catch (err) {
    console.error('[boekhoud-kaart]', err)
    return null
  }
}

/* ── Kwartaalcontrole voor de btw-aangifte ──────────────────────────────── */

export type KwartaalRij = {
  kwartaal: number
  crm: { omzet: number; btw: number; aantal: number }
  moneybird: { omzet: number; btw: number; aantal: number }
  sluit: boolean
}

export async function kwartaalControle(jaar: number): Promise<KwartaalRij[]> {
  const crmRows = await crmFacturenVoorJaar(jaar)
  const mb = await mbLijst<any>(`/sales_invoices?filter=period:${jaar}0101..${jaar}1231`, 10)
  const rijen: KwartaalRij[] = [1, 2, 3, 4].map(q => ({
    kwartaal: q, crm: { omzet: 0, btw: 0, aantal: 0 }, moneybird: { omzet: 0, btw: 0, aantal: 0 }, sluit: true,
  }))
  const kw = (d: unknown) => {
    const s = datumStr(d)
    return s ? Math.floor((Number(s.slice(5, 7)) - 1) / 3) : -1
  }
  for (const f of crmRows as any[]) {
    const q = kw(f.factuurdatum)
    if (q < 0) continue
    const t = berekenTotalen(parseRegels(f.regels), 0, Number(f.btw_pct ?? 21))
    rijen[q].crm.omzet += t.naTotaal
    rijen[q].crm.btw += t.btw
    rijen[q].crm.aantal++
  }
  for (const m of mb) {
    if (m.state === 'draft') continue
    const q = kw(m.invoice_date)
    if (q < 0) continue
    const ex = num(m.total_price_excl_tax), incl = num(m.total_price_incl_tax)
    rijen[q].moneybird.omzet += ex
    rijen[q].moneybird.btw += incl - ex
    rijen[q].moneybird.aantal++
  }
  for (const r of rijen) {
    r.crm.omzet = rond(r.crm.omzet); r.crm.btw = rond(r.crm.btw)
    r.moneybird.omzet = rond(r.moneybird.omzet); r.moneybird.btw = rond(r.moneybird.btw)
    r.sluit = Math.abs(r.crm.omzet - r.moneybird.omzet) <= 0.05 && Math.abs(r.crm.btw - r.moneybird.btw) <= 0.05
  }
  return rijen
}
