export const dynamic = 'force-dynamic'
export const revalidate = 0

import { sql } from '@/lib/db'
import { formatEuro } from '@/lib/utils'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import SignForm from '@/components/OfferteSignForm'
import OfferteGeopendMelder from '@/components/OfferteGeopendMelder'
import { offerteBetaling } from '@/lib/offerte-betalen'
import { haalKlantBlok } from '@/lib/klant-gegevens'
import OfferteDocument, { offerteNummer, offerteTotalen } from '@/components/OfferteDocument'
import { offerteFonts } from '@/lib/offerte-fonts'
import { batterijVoorWeergave } from '@/lib/thuisbatterij-server'
import { laadpaalVoorWeergave } from '@/lib/laadpaal-server'
import { tekenBestandUrlsVoorKlant } from '@/lib/bestanden'
import { formatDatumTijd } from '@/lib/tijd'

const SITE = 'https://portaal.ozvoltelektro.nl'
const PAGINA_CSS = `
          html, body { min-height: 100%; margin: 0; padding: 0; }
          body { background: #fff; -webkit-text-size-adjust: 100%; }
          html { scroll-behavior: smooth; }
          @media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto; } }
        `

// accept_token is willekeurige hex (32 of 24 bytes): andere waarden niet eens opzoeken
const isToken = (t: string) => /^[a-f0-9]{32,128}$/i.test(t)

const OG_TEKST = 'Bekijk uw offerte en accepteer deze eenvoudig online.'

// Titel en linkvoorbeeld (WhatsApp / iMessage)
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params
  const rows = isToken(token) ? await sql`SELECT offertenummer FROM offertes WHERE accept_token = ${token}` : []
  const titel = rows[0] ? `Offerte ${offerteNummer(rows[0])} — Ozvolt Elektrotechniek` : 'Offerte — Ozvolt Elektrotechniek'
  return {
    title: { absolute: titel },
    description: OG_TEKST,
    robots: { index: false, follow: false },
    manifest: null,
    appleWebApp: null,
    other: { 'apple-mobile-web-app-capable': '' }, // leeg = geen tag (root-layout zet hem voor de CRM-app)
    openGraph: {
      type: 'website',
      siteName: 'Ozvolt Elektrotechniek',
      title: titel,
      description: OG_TEKST,
      url: `${SITE}/offerte/${encodeURIComponent(token)}`,
      locale: 'nl_NL',
      images: [{ url: `${SITE}/og-offerte.png`, width: 1200, height: 630, alt: 'Ozvolt Elektrotechniek — offerte' }],
    },
    twitter: { card: 'summary_large_image' },
  }
}

export default async function OffertePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  if (!isToken(token)) notFound()

  const rows = await sql`
    SELECT o.*, k.naam AS klant_naam, k.email AS klant_email,
           k.telefoon AS klant_telefoon, k.locatie AS klant_adres,
           o.betaal_url, o.betaling_50_50, o.betaal_url_2
    FROM offertes o JOIN klanten k ON k.id = o.klant_id
    WHERE o.accept_token = ${token}
  `
  const o = rows[0]
  if (!o) notFound()

  // Thuisbatterij: actuele productgegevens en standaard omslagfoto (alleen publieke velden)
  o.batterij = await batterijVoorWeergave(o)
  // Laadpaal uit de productlijst (foto + specificaties); na tekenen de vastgelegde gegevens
  o.laadpaal = await laadpaalVoorWeergave(o)
  // Adresblok (zakelijk: bedrijfsnaam, t.a.v., KvK en btw-nummer); alleen weergave
  o.klant_blok = await haalKlantBlok(o.klant_id, o.klant_naam)
  const totalen = offerteTotalen(o)
  // Token/klantsessie is hierboven al gecontroleerd: alleen dan de Tikkie-links bepalen
  const isGeaccepteerd = !!o.accepted_at || o.status === 'geaccepteerd'
  const betaling = isGeaccepteerd ? await offerteBetaling(o).catch(err => { console.error('[offerte betaling]', err); return null }) : null
  // Bezoeker heeft alleen het offertetoken: geüploade bestanden (bijlagen, foto's) van déze klant
  // krijgen een tijdelijke ondertekende link; al het andere blijft onbereikbaar.
  const weergave = await tekenBestandUrlsVoorKlant(o, Number(o.klant_id))

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: PAGINA_CSS }} />
      <OfferteGeopendMelder token={token} />
      <div className={offerteFonts}>
        <OfferteDocument
          o={weergave}
          betaling={betaling}
          tekenen={
            <SignForm
              token={token}
              isGeaccepteerd={!!o.accepted_at || o.status === 'geaccepteerd'}
              acceptedName={o.accepted_name}
              acceptedAt={o.accepted_at ? formatDatumTijd(o.accepted_at) : null}
              klantEmail={o.klant_email ?? ''}
              totaal={formatEuro(totalen.inclBtw)}
              btwPct={Number(o.btw_pct ?? 21)}
              betaling={betaling}
            />
          }
        />
      </div>
    </>
  )
}
