import { NextRequest } from 'next/server'
import { sql } from '@/lib/db'
import { botAuth, botJson, botAlleenLezen, lijstParams } from '@/lib/bot-auth'
import { CATEGORIE_WAARDEN, productVoorRol } from '@/lib/producten'

export const dynamic = 'force-dynamic'

/*
 * GET /api/bot/producten?categorie=thuisbatterij&zoek=foxess&actief=alle
 * Productlijst voor de Calculator en Offertebot, mét inkoop en marge
 * (alleen Ahmet's eigen bots hebben een sleutel). Alleen-lezen; maakt geen tabel aan.
 */
export async function GET(req: NextRequest) {
  const geweigerd = botAuth(req)
  if (geweigerd) return geweigerd

  const { sp, patroon } = lijstParams(req)
  const categorieRaw = (sp.get('categorie') ?? '').trim()
  if (categorieRaw && !CATEGORIE_WAARDEN.includes(categorieRaw)) {
    return botJson({ fout: `Onbekende categorie; kies uit ${CATEGORIE_WAARDEN.join(', ')}` }, 400)
  }
  const categorie = categorieRaw || null
  const alleen = (sp.get('actief') ?? '').trim() !== 'alle'

  try {
    const rows = await sql`
      SELECT * FROM producten
      WHERE (${alleen}::boolean = FALSE OR actief = TRUE)
        AND (${categorie}::text IS NULL OR categorie = ${categorie})
        AND (${patroon}::text IS NULL OR merk ILIKE ${patroon} OR model ILIKE ${patroon}
             OR variant ILIKE ${patroon} OR omschrijving ILIKE ${patroon})
      ORDER BY categorie, merk, model, variant NULLS FIRST, id
    `
    const producten = rows.map((r: any) => {
      const p = productVoorRol(r, 'eigenaar')
      return {
        id: p.id,
        categorie: p.categorie,
        merk: p.merk,
        model: p.model,
        variant: p.variant,
        omschrijving: p.omschrijving,
        capaciteit_kwh: p.capaciteit_kwh,
        omvormer_geintegreerd: p.omvormer_geintegreerd,
        leverancier: p.leverancier ?? null,
        inkoopprijs_ex_btw: p.inkoopprijs_ex ?? null,
        verkoopprijs_ex_btw: p.verkoopprijs_ex,
        btw_tarief: p.btw_pct,
        marge_ex_btw: p.marge_ex ?? null,
        marge_pct: p.marge_pct ?? null,
        prijs_ontbreekt: p.verkoopprijs_ex === null || p.inkoopprijs_ex === null,
        garantie_jaren: p.garantie_jaren,
        actief: p.actief,
        notities_intern: p.notities_intern ?? null,
      }
    })
    return botJson({ aantal: producten.length, producten })
  } catch (err: any) {
    // Tabel bestaat nog niet (lazy aangemaakt bij eerste bezoek aan /producten)
    if (err?.code === '42P01') return botJson({ aantal: 0, producten: [] })
    console.error('[bot/producten]', err?.code ?? err)
    return botJson({ fout: 'Productlijst kon niet worden geladen' }, 500)
  }
}

export const { POST, PUT, PATCH, DELETE } = botAlleenLezen
