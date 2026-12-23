export const dynamic = 'force-dynamic'
export const revalidate = 0

import { redirect, notFound } from 'next/navigation'
import { getKlantSessie } from '@/lib/klant-sessie'
import { parseId } from '@/lib/validatie'
import { sql } from '@/lib/db'
import { formatEuro } from '@/lib/utils'
import Icon from '@/components/Icon'
import { offerteBetaling } from '@/lib/offerte-betalen'
import { haalKlantBlok } from '@/lib/klant-gegevens'
import OfferteDocument, { offerteTotalen } from '@/components/OfferteDocument'
import SignForm from '@/components/OfferteSignForm'
import OfferteGeopendMelder from '@/components/OfferteGeopendMelder'
import { offerteFonts } from '@/lib/offerte-fonts'
import { batterijVoorWeergave } from '@/lib/thuisbatterij-server'
import { laadpaalVoorWeergave } from '@/lib/laadpaal-server'
import { batterijIngevuld } from '@/lib/thuisbatterij'
import OffertePdfKnop from '@/components/OffertePdfKnop'
import crypto from 'crypto'
import { formatDatumTijd } from '@/lib/tijd'

export default async function KlantOffertePagina({ params }: { params: Promise<{ id: string }> }) {
  const { id: ruwId } = await params
  const klantId = await getKlantSessie()
  if (!klantId) redirect('/klant/geen-toegang')
  // Alleen een numeriek id; eigendom wordt in de query gecontroleerd (klant_id van de sessie)
  const id = parseId(ruwId)
  if (!id) notFound()

  const rows = await sql`
    SELECT o.*, k.naam AS klant_naam, k.email AS klant_email,
           k.telefoon AS klant_telefoon, k.locatie AS klant_adres
    FROM offertes o
    JOIN klanten k ON k.id = o.klant_id
    WHERE o.id = ${id} AND o.klant_id = ${klantId} AND o.status <> 'concept'
  `
  if (!rows[0]) notFound()
  const o = rows[0]

  // Zelfde tekenformulier als de publieke offerte-link: token zo nodig aanmaken
  if (!o.accept_token) {
    const upd = await sql`UPDATE offertes SET accept_token = COALESCE(accept_token, ${crypto.randomBytes(32).toString('hex')}) WHERE id = ${o.id} RETURNING accept_token`
    o.accept_token = upd[0].accept_token
  }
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

  return (
    <div className={offerteFonts}>
      <OfferteGeopendMelder token={o.accept_token} />
      <a href="/klant/dashboard" className="kp-terug">← Terug naar overzicht</a>
      <OfferteDocument
        o={o}
        betaling={betaling}
        tekenen={
          <SignForm
            token={o.accept_token}
            isGeaccepteerd={!!o.accepted_at || o.status === 'geaccepteerd'}
            acceptedName={o.accepted_name}
            acceptedAt={o.accepted_at ? formatDatumTijd(o.accepted_at) : null}
            klantEmail={o.klant_email ?? ''}
            totaal={formatEuro(totalen.inclBtw)}
            btwPct={Number(o.btw_pct ?? 21)}
            betaling={betaling}
          />
        }
        onderaan={batterijIngevuld(o.batterij) ? <OffertePdfKnop /> : (
          <a href={`/api/offertes/${o.id}/pdf?klant=1`} target="_blank" rel="noopener noreferrer" className="kp-pdf-knop">
            <Icon name="download" size={16} />
            PDF downloaden
          </a>
        )}
      />
    </div>
  )
}
