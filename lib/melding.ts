// Pushmeldingen naar Ahmets telefoon via het CRM zelf (web push, CRM als app op het beginscherm).
// De VAPID-sleutels worden bij het eerste gebruik aangemaakt en in de database bewaard,
// dus er hoeft niets in Vercel te worden ingesteld. Een mislukte melding wordt alleen gelogd.
import webpush from 'web-push'
import { sql } from '@/lib/db'

let _tabellenOk = false
async function zorgVoorTabellen() {
  if (_tabellenOk) return
  await sql`CREATE TABLE IF NOT EXISTS push_abonnementen (
    id            SERIAL PRIMARY KEY,
    endpoint      TEXT UNIQUE NOT NULL,
    p256dh        TEXT NOT NULL,
    auth          TEXT NOT NULL,
    apparaat      VARCHAR(255),
    aangemaakt_op TIMESTAMPTZ DEFAULT NOW()
  )`
  // Voor later (monteurs): wie hoort bij dit abonnement. Nu krijgt alleen de eigenaar pushes.
  await sql`ALTER TABLE push_abonnementen ADD COLUMN IF NOT EXISTS rol VARCHAR(30) NOT NULL DEFAULT 'eigenaar'`
  await sql`CREATE TABLE IF NOT EXISTS push_instellingen (
    soort VARCHAR(40) PRIMARY KEY,
    aan   BOOLEAN NOT NULL DEFAULT TRUE
  )`
  await sql`CREATE TABLE IF NOT EXISTS push_sleutels (
    id          INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    public_key  TEXT NOT NULL,
    private_key TEXT NOT NULL
  )`
  _tabellenOk = true
}

/* ── Instellingen: welke soorten pushmeldingen staan aan ─────────────── */

export const PUSH_SOORTEN = {
  betaling: 'Betalingen',
  offerte_geaccepteerd: 'Offertes geaccepteerd',
  betaalprobleem: 'Betaalproblemen',
  offerte_geopend: 'Offerte geopend',
  beveiliging: 'Beveiliging (nieuwe login, mislukte inlogpogingen)',
} as const
export type PushSoort = keyof typeof PUSH_SOORTEN

export function isPushSoort(s: unknown): s is PushSoort {
  return typeof s === 'string' && Object.prototype.hasOwnProperty.call(PUSH_SOORTEN, s)
}

/** Alle soorten staan standaard aan; alleen een uitgezette soort staat als rij in de tabel */
export async function pushInstellingen(): Promise<Record<PushSoort, boolean>> {
  await zorgVoorTabellen()
  const uit = new Set((await sql`SELECT soort FROM push_instellingen WHERE aan = FALSE`).map(r => r.soort))
  const res = {} as Record<PushSoort, boolean>
  for (const s of Object.keys(PUSH_SOORTEN) as PushSoort[]) res[s] = !uit.has(s)
  return res
}

export async function zetPushInstelling(soort: PushSoort, aan: boolean) {
  await zorgVoorTabellen()
  await sql`
    INSERT INTO push_instellingen (soort, aan) VALUES (${soort}, ${aan})
    ON CONFLICT (soort) DO UPDATE SET aan = EXCLUDED.aan
  `
}

export async function vapidSleutels(): Promise<{ publicKey: string; privateKey: string }> {
  await zorgVoorTabellen()
  const rows = await sql`SELECT public_key, private_key FROM push_sleutels WHERE id = 1`
  if (rows[0]) return { publicKey: rows[0].public_key, privateKey: rows[0].private_key }
  const nieuw = webpush.generateVAPIDKeys()
  await sql`INSERT INTO push_sleutels (id, public_key, private_key) VALUES (1, ${nieuw.publicKey}, ${nieuw.privateKey}) ON CONFLICT (id) DO NOTHING`
  const opnieuw = await sql`SELECT public_key, private_key FROM push_sleutels WHERE id = 1`
  return { publicKey: opnieuw[0].public_key, privateKey: opnieuw[0].private_key }
}

export async function bewaarAbonnement(sub: { endpoint: string; keys: { p256dh: string; auth: string } }, apparaat: string | null) {
  await zorgVoorTabellen()
  await sql`
    INSERT INTO push_abonnementen (endpoint, p256dh, auth, apparaat)
    VALUES (${sub.endpoint}, ${sub.keys.p256dh}, ${sub.keys.auth}, ${apparaat})
    ON CONFLICT (endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, apparaat = EXCLUDED.apparaat
  `
}

export async function verwijderAbonnement(endpoint: string) {
  await zorgVoorTabellen()
  await sql`DELETE FROM push_abonnementen WHERE endpoint = ${endpoint}`
}

// link: pad binnen het CRM, bijv. '/offertes/12'.
// soort: als gegeven, alleen versturen als die soort in de instellingen aan staat.
// Zonder soort (testmelding, bot) gaat hij altijd. Alleen naar abonnementen van de eigenaar.
export async function stuurPushMelding(p: { titel: string; bericht: string; link?: string; soort?: PushSoort }) {
  try {
    const { publicKey, privateKey } = await vapidSleutels()
    if (p.soort && !(await pushInstellingen())[p.soort]) return
    const abonnementen = await sql`SELECT endpoint, p256dh, auth FROM push_abonnementen WHERE rol = 'eigenaar'`
    if (!abonnementen.length) return
    const payload = JSON.stringify({ titel: p.titel, bericht: p.bericht, link: p.link ?? '/notificaties' })
    const opties = {
      vapidDetails: { subject: 'mailto:info@ozvoltelektro.nl', publicKey, privateKey },
      TTL: 60 * 60 * 24,
      urgency: 'high' as const,
    }
    await Promise.all(abonnementen.map(async a => {
      try {
        await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, payload, opties)
      } catch (err: any) {
        // 404/410: abonnement bestaat niet meer (app verwijderd, meldingen uitgezet)
        if (err?.statusCode === 404 || err?.statusCode === 410) await verwijderAbonnement(a.endpoint)
        else console.error('[pushmelding]', err?.statusCode, err?.body ?? err)
      }
    }))
  } catch (err) {
    console.error('[pushmelding]', err)
  }
}

/**
 * Eén centrale melding: schrijft de rij in admin_notifications (het belletje in het CRM)
 * en stuurt, als `push` een soort is, ook een pushmelding naar de telefoon.
 * Gooit nooit: een mislukte melding mag de hoofdactie niet laten mislukken.
 * `pushTitel`/`pushBericht` overschrijven de tekst van de push (korter dan in het CRM).
 */
export async function meld(p: {
  type: string
  titel: string
  bericht: string
  link: string
  push?: PushSoort | false
  pushTitel?: string
  pushBericht?: string
}): Promise<void> {
  try {
    await sql`INSERT INTO admin_notifications (type, titel, bericht, link) VALUES (${p.type}, ${p.titel}, ${p.bericht}, ${p.link})`
  } catch (err) {
    console.error('[melding]', p.type, err)
  }
  if (p.push) {
    await stuurPushMelding({ titel: p.pushTitel ?? p.titel, bericht: p.pushBericht ?? p.bericht, link: p.link, soort: p.push })
  }
}
