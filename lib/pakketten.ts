import { sql } from '@/lib/db'
import { ensureProductenTabel, productVoorRol, type Rol } from '@/lib/producten'
import { leesBatterijStandaard } from '@/lib/batterij-standaard'
import { normaliseerUoItem, type UoItem } from '@/lib/uitgangspunten'
import {
  PAKKET_CATEGORIEEN, leesUoItemsPakket, leesWaItems, normaliseerPakketRegel, productNaamKort,
  type Pakket, type PakketBlok, type PakketProduct, type PakketRegel, type PakketWaItem,
} from '@/lib/pakketten-shared'

export * from '@/lib/pakketten-shared'

/* ---------- Database ---------- */

let _ensured: Promise<void> | null = null
/** Lazy: tabellen offerte_pakketten en offerte_pakket_regels, kolom offertes.pakket_ids en de eenmalige startpakketten. */
export function ensurePakkettenTabellen(): Promise<void> {
  // Gelijktijdige aanroepen delen één aanmaakronde; bij een fout de volgende keer opnieuw proberen
  _ensured ??= maakPakkettenTabellen().catch(err => { _ensured = null; throw err })
  return _ensured
}

async function maakPakkettenTabellen(): Promise<void> {
  await ensureProductenTabel()
  await sql`
    CREATE TABLE IF NOT EXISTS offerte_pakketten (
      id SERIAL PRIMARY KEY,
      naam TEXT NOT NULL DEFAULT '',
      omschrijving TEXT NOT NULL DEFAULT '',
      categorie TEXT NOT NULL DEFAULT 'overig',
      actief BOOLEAN NOT NULL DEFAULT TRUE,
      volgorde INTEGER NOT NULL DEFAULT 0,
      uo_items JSONB NOT NULL DEFAULT '[]'::jsonb,
      wa_items JSONB NOT NULL DEFAULT '[]'::jsonb,
      blok TEXT,
      seed_sleutel TEXT UNIQUE,
      aangemaakt_op TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      bijgewerkt_op TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
  await sql`
    CREATE TABLE IF NOT EXISTS offerte_pakket_regels (
      id SERIAL PRIMARY KEY,
      pakket_id INTEGER NOT NULL REFERENCES offerte_pakketten(id) ON DELETE CASCADE,
      volgorde INTEGER NOT NULL DEFAULT 0,
      product_id INTEGER REFERENCES producten(id) ON DELETE SET NULL,
      omschrijving TEXT NOT NULL DEFAULT '',
      beschrijving TEXT NOT NULL DEFAULT '',
      aantal NUMERIC(12,2) NOT NULL DEFAULT 1,
      prijs NUMERIC(12,2),
      btw INTEGER NOT NULL DEFAULT 21,
      aantal_vragen BOOLEAN NOT NULL DEFAULT FALSE,
      eenheid TEXT
    )
  `
  await sql`CREATE INDEX IF NOT EXISTS offerte_pakket_regels_pakket ON offerte_pakket_regels (pakket_id, volgorde)`
  await ensurePakketIdsKolom()
  await seedStartpakketten()
}

let _pakketIds = false
/** Lazy: kolom offertes.pakket_ids (intern, statistiek): uit welke pakketten een offerte is opgebouwd. Nooit naar klant, PDF of mail. */
export async function ensurePakketIdsKolom(): Promise<void> {
  if (_pakketIds) return
  await sql`ALTER TABLE offertes ADD COLUMN IF NOT EXISTS pakket_ids JSONB`
  _pakketIds = true
}

/* ---------- Startpakketten (eenmalig) ----------
   Alleen toevoegen, nooit verwijderen of bijwerken. Na de eerste keer staat er een markering in
   producten_markeringen, zodat een verwijderd startpakket niet terugkomt. ON CONFLICT op seed_sleutel
   voorkomt dubbelen als twee verzoeken tegelijk seeden (regels alleen bij een echt nieuw pakket).
   Prijzen staan leeg of komen uit de productlijst: Ahmet kijkt ze na. */

type SeedRegel = Omit<PakketRegel, 'product' | 'beschrijving' | 'prijs' | 'btw' | 'aantal_vragen' | 'eenheid'> &
  Partial<Pick<PakketRegel, 'beschrijving' | 'prijs' | 'btw' | 'aantal_vragen' | 'eenheid'>>
type SeedPakket = {
  sleutel: string; naam: string; omschrijving: string; categorie: string; blok: PakketBlok | null
  uo: UoItem[]; wa: PakketWaItem[]; regels: SeedRegel[]
}

const up = (titel: string, tekst: string): UoItem => ({ soort: 'uitgangspunt', titel, tekst, meerprijs: null })
const optie = (titel: string, tekst: string): UoItem => ({ soort: 'optie', titel, tekst, meerprijs: null })
const wa = (omschrijving: string, door: PakketWaItem['door']): PakketWaItem => ({ omschrijving, door, toelichting: '' })

async function startpakketten(): Promise<SeedPakket[]> {
  const laadpaal = (await sql`SELECT id FROM producten WHERE categorie = 'laadpaal' AND actief = TRUE ORDER BY id LIMIT 1`)[0]
  const laadpaalRegel: SeedRegel = laadpaal
    ? { product_id: Number(laadpaal.id), omschrijving: '', aantal: 1 }
    : { product_id: null, omschrijving: 'Laadpaal 11 kW (merk en type in overleg)', aantal: 1 }

  // Thuisbatterij: uit de bestaande batterijstandaard (opgeslagen of startversie), plus het installatiepakket
  const st = await leesBatterijStandaard().catch(() => null)
  const moduleId = Number(st?.batterij?.module_id) || null
  const batRegels: SeedRegel[] = (Array.isArray(st?.regels) ? st!.regels : [])
    .filter((r: any) => r && String(r.omschrijving ?? '').trim())
    .map((r: any) => {
      const pid = Number(r.product_id) || null
      return {
        product_id: pid,
        omschrijving: pid ? '' : String(r.omschrijving),
        beschrijving: String(r.beschrijving ?? ''),
        aantal: Number(r.aantal) || 1,
        prijs: pid ? null : (Number(r.prijs) || null),
        btw: Number(r.btw ?? 21),
        ...(pid && pid === moduleId ? { aantal_vragen: true, eenheid: 'st' } : {}),
      }
    })
  const inst = (await sql`SELECT id FROM producten WHERE seed_sleutel = 'installatiepakket-thuisbatterij'`)[0]
  if (inst && !batRegels.some(r => r.product_id === Number(inst.id))) {
    batRegels.push({ product_id: Number(inst.id), omschrijving: '', aantal: 1 })
  }

  return [
    {
      sleutel: 'laadpaal-11kw', naam: 'Laadpaal 11 kW', categorie: 'laadpaal', blok: 'laadpaal',
      omschrijving: 'Laadpaal 11 kW aan de gevel, met eigen groep, aardlekbeveiliging en app.',
      regels: [
        laadpaalRegel,
        { product_id: null, omschrijving: 'Installatiekabel 5×6 mm²', aantal: 10, aantal_vragen: true, eenheid: 'm' },
        { product_id: null, omschrijving: 'Aardlekautomaat 4-polig type A met DC-detectie (of type B)', aantal: 1 },
        { product_id: null, omschrijving: 'Extra groep in de meterkast, inclusief aansluiten', aantal: 1 },
        { product_id: null, omschrijving: 'Montage en inregelen laadpaal', aantal: 1 },
        { product_id: null, omschrijving: 'Aanmelden en instellen app', aantal: 1 },
        { product_id: null, omschrijving: 'Voorrijden', aantal: 1 },
      ],
      uo: [
        up('Meterkast', 'De woning heeft een 3-fase aansluiting (minimaal 3×25 A) en de meterkast heeft ruimte voor een extra groep.'),
        up('Kabelroute', 'De kabel loopt van de meterkast naar de laadpaal zonder graafwerk en zonder boren door dragende muren. De prijs gaat uit van het opgegeven aantal meters; meer meters volgens nacalculatie.'),
        up('Montageplek', 'De laadpaal komt aan een stevige gevel bij de parkeerplek. Een paal of voet is niet inbegrepen.'),
        optie('Dynamische load balancing', 'Regelt het laadvermogen op basis van het verbruik in huis, zodat de hoofdzekering niet overbelast raakt.'),
      ],
      wa: [
        wa('Meterkast en parkeerplek vrij en bereikbaar op de installatiedag', 'klant'),
        wa('Uitleg van de laadpaal en de app bij oplevering', 'ozvolt'),
      ],
    },
    {
      sleutel: 'groepenkast-vervangen', naam: 'Groepenkast vervangen', categorie: 'groepenkast', blok: null,
      omschrijving: 'Nieuwe 3-fase groepenkast met aardlekautomaten, doorgemeten volgens NEN 1010.',
      regels: [
        { product_id: null, omschrijving: 'Groepenkast 3-fase, compleet met hoofdschakelaar', aantal: 1 },
        { product_id: null, omschrijving: 'Aardlekautomaat 1P+N', aantal: 8, aantal_vragen: true, eenheid: 'st' },
        { product_id: null, omschrijving: 'Bestaande groepen overzetten en aansluiten', aantal: 1 },
        { product_id: null, omschrijving: 'Installatie doormeten volgens NEN 1010 en groepenverklaring', aantal: 1 },
        { product_id: null, omschrijving: 'Voorrijden', aantal: 1 },
      ],
      uo: [
        up('Bestaande bekabeling', 'De bestaande bekabeling is in goede staat en wordt hergebruikt. Gebreken die bij het doormeten blijken, herstellen we na overleg als meerwerk.'),
        up('Stroomonderbreking', 'Tijdens het vervangen is de stroom in de woning enkele uren uit.'),
        up('Aansluiting netbeheerder', 'De meter en de hoofdzekering blijven ongewijzigd. Werk door de netbeheerder is niet inbegrepen.'),
      ],
      wa: [
        wa('Meterkast vrijmaken en bereikbaar houden', 'klant'),
        wa('Groepenverklaring en meetrapport na oplevering', 'ozvolt'),
      ],
    },
    {
      sleutel: 'thuisbatterij', naam: 'Thuisbatterij', categorie: 'thuisbatterij', blok: 'thuisbatterij',
      omschrijving: 'Thuisbatterij bij bestaande zonnepanelen volgens de batterijstandaard, inclusief installatiepakket.',
      regels: batRegels,
      uo: [
        up('Bestaande zonnepanelen', 'De thuisbatterij komt bij een bestaande installatie met zonnepanelen.'),
        up('Plaatsing', 'De batterij komt op een droge, vorstvrije plek dicht bij de meterkast.'),
        up('Meterkast', 'De woning heeft een 3-fase aansluiting en de meterkast heeft ruimte voor een extra groep.'),
      ],
      wa: [
        wa('Plek voor de batterij vrijmaken', 'klant'),
        wa('App instellen en uitleg bij oplevering', 'ozvolt'),
      ],
    },
  ]
}

async function seedStartpakketten(): Promise<void> {
  await sql`CREATE TABLE IF NOT EXISTS producten_markeringen (sleutel TEXT PRIMARY KEY, op TIMESTAMPTZ NOT NULL DEFAULT NOW())`
  const gedaan = await sql`SELECT 1 FROM producten_markeringen WHERE sleutel = 'pakketten_start_v1'`
  if (gedaan.length > 0) return
  const lijst = await startpakketten()
  for (const [i, p] of lijst.entries()) {
    const rows = await sql`
      INSERT INTO offerte_pakketten (naam, omschrijving, categorie, actief, volgorde, uo_items, wa_items, blok, seed_sleutel)
      VALUES (${p.naam}, ${p.omschrijving}, ${p.categorie}, TRUE, ${i + 1}, ${JSON.stringify(p.uo)}::jsonb,
              ${JSON.stringify(p.wa)}::jsonb, ${p.blok}, ${p.sleutel})
      ON CONFLICT (seed_sleutel) DO NOTHING
      RETURNING id
    `
    if (rows[0]) await schrijfRegels(Number(rows[0].id), p.regels.map(normaliseerPakketRegel))
  }
  await sql`INSERT INTO producten_markeringen (sleutel) VALUES ('pakketten_start_v1') ON CONFLICT DO NOTHING`
}

/** Vervangt alle regels van een pakket in één statement (verwijderen + invoegen samen). */
async function schrijfRegels(pakketId: number, regels: PakketRegel[]): Promise<void> {
  const data = regels.slice(0, 200).map((r, i) => ({
    volgorde: i + 1, product_id: r.product_id, omschrijving: r.omschrijving, beschrijving: r.beschrijving,
    aantal: r.aantal, prijs: r.product_id ? null : r.prijs, btw: r.btw, aantal_vragen: r.aantal_vragen, eenheid: r.eenheid,
  }))
  await sql`
    WITH weg AS (DELETE FROM offerte_pakket_regels WHERE pakket_id = ${pakketId})
    INSERT INTO offerte_pakket_regels (pakket_id, volgorde, product_id, omschrijving, beschrijving, aantal, prijs, btw, aantal_vragen, eenheid)
    SELECT ${pakketId}, x.volgorde, p.id, x.omschrijving, x.beschrijving, x.aantal, x.prijs, x.btw, x.aantal_vragen, x.eenheid
    FROM jsonb_to_recordset(${JSON.stringify(data)}::jsonb) AS x(
      volgorde INTEGER, product_id INTEGER, omschrijving TEXT, beschrijving TEXT, aantal NUMERIC, prijs NUMERIC,
      btw INTEGER, aantal_vragen BOOLEAN, eenheid TEXT)
    LEFT JOIN producten p ON p.id = x.product_id
  `
}

/* ---------- Ophalen ---------- */

function productVoorPakket(r: any, rol: Rol): PakketProduct {
  const p = productVoorRol(r, rol)
  return {
    id: p.id,
    naam: productNaamKort(p),
    omschrijving: p.omschrijving,
    categorie: p.categorie,
    verkoopprijs_ex: p.verkoopprijs_ex,
    btw_pct: p.btw_pct,
    actief: p.actief,
    ...('inkoopprijs_ex' in p ? { inkoopprijs_ex: p.inkoopprijs_ex ?? null } : {}),
  }
}

function pakketUitRij(r: any, regels: PakketRegel[]): Pakket {
  return {
    id: Number(r.id),
    naam: r.naam ?? '',
    omschrijving: r.omschrijving ?? '',
    categorie: r.categorie ?? 'overig',
    actief: r.actief !== false,
    volgorde: Number(r.volgorde ?? 0),
    uo_items: leesUoItemsPakket(r.uo_items),
    wa_items: leesWaItems(r.wa_items),
    blok: r.blok === 'laadpaal' || r.blok === 'thuisbatterij' ? r.blok : null,
    seed_sleutel: r.seed_sleutel ?? null,
    regels,
    aangemaakt_op: r.aangemaakt_op ? new Date(r.aangemaakt_op).toISOString() : '',
    bijgewerkt_op: r.bijgewerkt_op ? new Date(r.bijgewerkt_op).toISOString() : '',
  }
}

/** Pakketten met regels en het actuele product per regel (inkoop alleen voor de eigenaar). */
export async function allePakketten(rol: Rol, opts: { alleenActief?: boolean; id?: number } = {}): Promise<Pakket[]> {
  await ensurePakkettenTabellen()
  const alleenActief = !!opts.alleenActief
  const id = opts.id ?? null
  const [pakketRows, regelRows] = await Promise.all([
    sql`SELECT * FROM offerte_pakketten
        WHERE (${alleenActief}::boolean = FALSE OR actief = TRUE) AND (${id}::int IS NULL OR id = ${id}::int)
        ORDER BY volgorde, naam, id`,
    sql`SELECT r.*, to_jsonb(p.*) AS product FROM offerte_pakket_regels r
        LEFT JOIN producten p ON p.id = r.product_id
        WHERE ${id}::int IS NULL OR r.pakket_id = ${id}::int
        ORDER BY r.pakket_id, r.volgorde, r.id`,
  ])
  const perPakket = new Map<number, PakketRegel[]>()
  for (const r of regelRows as any[]) {
    const regel: PakketRegel = {
      ...normaliseerPakketRegel({ ...r, aantal: Number(r.aantal), prijs: r.prijs === null ? null : Number(r.prijs) }),
      product: r.product ? productVoorPakket(r.product, rol) : null,
    }
    const k = Number(r.pakket_id)
    if (!perPakket.has(k)) perPakket.set(k, [])
    perPakket.get(k)!.push(regel)
  }
  return (pakketRows as any[]).map(r => pakketUitRij(r, perPakket.get(Number(r.id)) ?? []))
}

export async function pakketOphalen(id: number, rol: Rol): Promise<Pakket | null> {
  return (await allePakketten(rol, { id }))[0] ?? null
}

/* ---------- Opslaan ---------- */

const CATEGORIE_WAARDEN = PAKKET_CATEGORIEEN.map(c => c.waarde) as string[]

export type PakketInvoer = {
  naam: string; omschrijving: string; categorie: string; actief: boolean; blok: PakketBlok | null
  uo_items: UoItem[]; wa_items: PakketWaItem[]; regels: PakketRegel[]
}

/** Invoer van de pakketeditor controleren; geeft { fout } of de schone waarden. */
export function leesPakketInvoer(body: any): { fout: string } | { waarden: PakketInvoer } {
  const naam = typeof body?.naam === 'string' ? body.naam.trim().slice(0, 150) : ''
  if (!naam) return { fout: 'Geef het pakket een naam' }
  const categorie = CATEGORIE_WAARDEN.includes(String(body?.categorie)) ? String(body.categorie) : 'overig'
  const blok = body?.blok === 'laadpaal' || body?.blok === 'thuisbatterij' ? body.blok : null
  const ruw = Array.isArray(body?.regels) ? body.regels : []
  if (ruw.length > 200) return { fout: 'Een pakket heeft maximaal 200 regels' }
  const regels = ruw.map(normaliseerPakketRegel)
  const leeg = regels.findIndex((r: PakketRegel) => !r.product_id && !r.omschrijving.trim())
  if (leeg >= 0) return { fout: `Regel ${leeg + 1}: vul een omschrijving in of kies een product` }
  const uo = (Array.isArray(body?.uo_items) ? body.uo_items : []).slice(0, 100).map(normaliseerUoItem)
    .filter((i: UoItem) => i.titel.trim() || i.tekst.trim() || i.meerprijs !== null)
  return {
    waarden: {
      naam, categorie, blok, regels, uo_items: uo,
      omschrijving: typeof body?.omschrijving === 'string' ? body.omschrijving.trim().slice(0, 1000) : '',
      actief: body?.actief !== false,
      wa_items: leesWaItems(Array.isArray(body?.wa_items) ? body.wa_items.slice(0, 100) : []),
    },
  }
}

export async function pakketAanmaken(w: PakketInvoer): Promise<number> {
  await ensurePakkettenTabellen()
  const rows = await sql`
    INSERT INTO offerte_pakketten (naam, omschrijving, categorie, actief, volgorde, uo_items, wa_items, blok)
    VALUES (${w.naam}, ${w.omschrijving}, ${w.categorie}, ${w.actief},
            (SELECT COALESCE(MAX(volgorde), 0) + 1 FROM offerte_pakketten),
            ${JSON.stringify(w.uo_items)}::jsonb, ${JSON.stringify(w.wa_items)}::jsonb, ${w.blok})
    RETURNING id
  `
  const id = Number(rows[0].id)
  await schrijfRegels(id, w.regels)
  return id
}

export async function pakketBijwerken(id: number, w: PakketInvoer): Promise<boolean> {
  await ensurePakkettenTabellen()
  const rows = await sql`
    UPDATE offerte_pakketten SET naam = ${w.naam}, omschrijving = ${w.omschrijving}, categorie = ${w.categorie},
      actief = ${w.actief}, uo_items = ${JSON.stringify(w.uo_items)}::jsonb, wa_items = ${JSON.stringify(w.wa_items)}::jsonb,
      blok = ${w.blok}, bijgewerkt_op = NOW()
    WHERE id = ${id}
    RETURNING id
  `
  if (!rows[0]) return false
  await schrijfRegels(id, w.regels)
  return true
}

export async function pakketDupliceren(id: number): Promise<number | null> {
  await ensurePakkettenTabellen()
  const rows = await sql`
    INSERT INTO offerte_pakketten (naam, omschrijving, categorie, actief, volgorde, uo_items, wa_items, blok)
    SELECT naam || ' (kopie)', omschrijving, categorie, actief, (SELECT COALESCE(MAX(volgorde), 0) + 1 FROM offerte_pakketten),
           uo_items, wa_items, blok
    FROM offerte_pakketten WHERE id = ${id}
    RETURNING id
  `
  if (!rows[0]) return null
  const nieuw = Number(rows[0].id)
  await sql`
    INSERT INTO offerte_pakket_regels (pakket_id, volgorde, product_id, omschrijving, beschrijving, aantal, prijs, btw, aantal_vragen, eenheid)
    SELECT ${nieuw}, volgorde, product_id, omschrijving, beschrijving, aantal, prijs, btw, aantal_vragen, eenheid
    FROM offerte_pakket_regels WHERE pakket_id = ${id}
  `
  return nieuw
}
