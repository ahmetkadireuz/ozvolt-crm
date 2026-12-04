import { randomBytes } from 'crypto'
import { sql } from '@/lib/db'
import { ensureFactuurKolommen } from '@/lib/facturen'

/* ============================================================
   Demo-klant voor de beoordeling door de Rabobank (Smart Pay).
   Maakt eenmalig (idempotent) een klant met project, geaccepteerde
   50/50-offerte en twee facturen (voorschot betaald, eind open),
   zodat de Rabobank met een klantportaallink kan rondkijken.

   Alles is gemarkeerd met is_demo = TRUE:
   - nooit versturen (mail), geen Tikkie, niet naar Moneybird;
   - telt niet mee in dashboard, fiscaal, te-laat-meldingen.
   - factuurnummers DEMO-001/DEMO-002 en offertenummer 0: de echte
     nummering (F<jj><nr>, OZVT-xxxx) loopt er niet door.
   ============================================================ */

export const DEMO_KLANT_NAAM = 'Demo Rabobank Beoordeling'
const DEMO_VOORSCHOT = 'DEMO-001'
const DEMO_EIND = 'DEMO-002'
const DEMO_OFFERTENUMMER = 0

const BTW = 21
const REGELS = [
  { omschrijving: 'Groepenkast vervangen (3-fase, 8 groepen, 2 aardlekschakelaars)', beschrijving: 'Inclusief hoofdschakelaar en aansluiten bestaande groepen', aantal: 1, prijs: 650, btw: BTW },
  { omschrijving: 'Arbeid elektromonteur', aantal: 6, prijs: 55, btw: BTW },
  { omschrijving: 'Klein materiaal en afvoer oude groepenkast', aantal: 1, prijs: 45, btw: BTW },
  { omschrijving: 'Eindmeting en opleverrapport (NEN 1010)', aantal: 1, prijs: 0, btw: BTW },
]

export type DemoResultaat = { klantId: number; klusId: number; offerteId: number; voorschotId: number; eindId: number; nieuw: boolean }

export async function demoKlantStatus(): Promise<{ klantId: number; email: string | null } | null> {
  await ensureFactuurKolommen()
  const rows = await sql`SELECT id, email FROM klanten WHERE is_demo AND naam = ${DEMO_KLANT_NAAM} ORDER BY id LIMIT 1`
  return rows[0] ? { klantId: rows[0].id, email: rows[0].email ?? null } : null
}

/** Idempotent: bestaande onderdelen worden hergebruikt, ontbrekende aangemaakt. */
export async function zorgVoorDemoKlant(email?: string | null): Promise<DemoResultaat> {
  await ensureFactuurKolommen()
  const mail = email?.trim() || null
  let nieuw = false

  // 1. Klant
  let klant = (await sql`SELECT id FROM klanten WHERE is_demo AND naam = ${DEMO_KLANT_NAAM} ORDER BY id LIMIT 1`)[0]
  if (!klant) {
    klant = (await sql`
      INSERT INTO klanten (naam, email, telefoon, type, locatie, is_demo)
      VALUES (${DEMO_KLANT_NAAM}, ${mail}, NULL, 'Particulier', 'Demostraat 1, 1234 AB Voorbeeldstad', TRUE)
      RETURNING id
    `)[0]
    nieuw = true
  } else if (mail) {
    await sql`UPDATE klanten SET email = ${mail} WHERE id = ${klant.id} AND is_demo`
  }
  const klantId: number = klant.id

  // 2. Project
  let klus = (await sql`SELECT id FROM klussen WHERE klant_id = ${klantId} ORDER BY id LIMIT 1`)[0]
  if (!klus) {
    klus = (await sql`
      INSERT INTO klussen (klant_id, type_werk, omschrijving, bron, status)
      VALUES (${klantId}, 'Groepenkast vervangen', 'Demo-project voor de beoordeling door de Rabobank. Geen echte opdracht.', 'demo', 'gepland')
      RETURNING id
    `)[0]
  }
  const klusId: number = klus.id

  // 3. Geaccepteerde 50/50-offerte (offertenummer 0, telt niet mee in de reeks)
  let offerte = (await sql`SELECT id FROM offertes WHERE klant_id = ${klantId} AND is_demo ORDER BY id LIMIT 1`)[0]
  if (!offerte) {
    const token = randomBytes(24).toString('hex')
    offerte = (await sql`
      INSERT INTO offertes (offertenummer, klant_id, klus_id, status, datum, geldig_tot, regels, korting_pct, btw_pct,
                            notities, accept_token, sent_at, accepted_at, accepted_name, accepted_email, betaling_50_50, is_demo)
      VALUES (${DEMO_OFFERTENUMMER}, ${klantId}, ${klusId}, 'geaccepteerd', CURRENT_DATE - 21, CURRENT_DATE + 9,
              ${JSON.stringify(REGELS)}::jsonb, 0, ${BTW}, 'Demo-offerte (Rabobank-beoordeling)', ${token},
              NOW() - INTERVAL '21 days', NOW() - INTERVAL '20 days', ${DEMO_KLANT_NAAM}, ${mail}, TRUE, TRUE)
      RETURNING id
    `)[0]
  }
  const offerteId: number = offerte.id

  // 4. Voorschot (betaald) en eindfactuur (open), elk 50%
  const excl = REGELS.reduce((s, r) => s + r.aantal * r.prijs, 0)
  const helft = Math.round((excl / 2) * 100) / 100
  let voorschot = (await sql`SELECT id FROM facturen WHERE factuurnummer = ${DEMO_VOORSCHOT}`)[0]
  if (!voorschot) {
    const regels = [{ omschrijving: `Voorschot 50% op offerte OZVT-0000`, beschrijving: `Restant volgt op eindfactuur ${DEMO_EIND}`, aantal: 1, prijs: helft, btw: BTW }]
    voorschot = (await sql`
      INSERT INTO facturen (factuurnummer, klant_id, klus_id, offerte_id, status, factuurdatum, betalingstermijn,
                            regels, btw_pct, notities, soort, betaling_50_50, is_demo)
      VALUES (${DEMO_VOORSCHOT}, ${klantId}, ${klusId}, ${offerteId}, 'betaald', CURRENT_DATE - 18, 14,
              ${JSON.stringify(regels)}::jsonb, ${BTW}, NULL, 'voorschot', FALSE, TRUE)
      RETURNING id
    `)[0]
  }
  let eind = (await sql`SELECT id FROM facturen WHERE factuurnummer = ${DEMO_EIND}`)[0]
  if (!eind) {
    const regels = [
      ...REGELS,
      { omschrijving: `Af: voorschotfactuur ${DEMO_VOORSCHOT}`, aantal: 1, prijs: -helft, btw: BTW },
    ]
    eind = (await sql`
      INSERT INTO facturen (factuurnummer, klant_id, klus_id, offerte_id, status, factuurdatum, betalingstermijn,
                            regels, btw_pct, notities, soort, betaling_50_50, gekoppelde_factuur_id, is_demo)
      VALUES (${DEMO_EIND}, ${klantId}, ${klusId}, ${offerteId}, 'verstuurd', CURRENT_DATE - 2, 14,
              ${JSON.stringify(regels)}::jsonb, ${BTW}, NULL, 'eind', FALSE, ${voorschot.id}, TRUE)
      RETURNING id
    `)[0]
  }
  await sql`UPDATE facturen SET gekoppelde_factuur_id = ${eind.id} WHERE id = ${voorschot.id} AND is_demo AND gekoppelde_factuur_id IS NULL`

  return { klantId, klusId, offerteId, voorschotId: voorschot.id, eindId: eind.id, nieuw }
}
