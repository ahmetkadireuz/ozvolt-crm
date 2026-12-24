import { NextRequest, NextResponse } from 'next/server'
import { getSession, heeftRol } from '@/lib/session'
import { getKlantSessieFromReq } from '@/lib/klant-sessie'
import { controleerLink, haalBestand, klantMagBestand, leesBlob, type Bestand } from '@/lib/bestanden'

export const dynamic = 'force-dynamic'

/*
 * GET /api/bestanden/<id> — serveert een geüpload bestand. Toegang:
 *  1. ingelogde CRM-gebruiker (eigenaar/monteur): alles;
 *  2. geldige ondertekende link (?l=…, bv. vanaf de publieke offertepagina of uit een mail);
 *  3. klantsessie: alleen bestanden voor díe klant (opleverrapport, groenverklaring,
 *     offertebijlage/-foto van zijn eigen offerte) en algemene productfoto's — nooit dossierfoto's.
 * Geen toegang of onbekend id: altijd 404 (we verraden niet of een bestand bestaat).
 * Deze route staat in proxy.ts als publiek pad; de controle gebeurt hier.
 */

const NIET_GEVONDEN = () => new NextResponse('Niet gevonden', {
  status: 404,
  headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
})

async function magZien(req: NextRequest, b: Bestand): Promise<boolean> {
  const sessie = await getSession()
  if (sessie?.loggedIn && heeftRol(sessie, ['eigenaar', 'meekijk', 'monteur'])) return true
  if (controleerLink(b.id, req.nextUrl.searchParams.get('l'))) return true
  const klantId = await getKlantSessieFromReq(req)
  if (klantId && await klantMagBestand(b, klantId)) return true
  return false
}

function bestandsnaam(b: Bestand) {
  const ext = b.blob_pad.match(/\.([a-z0-9]+)$/)?.[1] ?? ''
  const basis = (b.naam ?? 'bestand').replace(/\.[a-z0-9]{1,5}$/i, '')
  const ascii = basis.replace(/[^A-Za-z0-9 ._-]/g, '_').slice(0, 80) || 'bestand'
  const volledig = ext ? `${basis}.${ext}` : basis
  return `filename="${ascii}${ext ? '.' + ext : ''}"; filename*=UTF-8''${encodeURIComponent(volledig)}`
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const b = await haalBestand(id).catch(() => null)
  if (!b || !await magZien(req, b)) return NIET_GEVONDEN()

  const r = await leesBlob(b).catch(err => { console.error('[bestanden] lezen mislukt:', err?.message ?? err); return null })
  if (!r) return NIET_GEVONDEN()

  const inline = (b.mime.startsWith('image/') || b.mime === 'application/pdf') && req.nextUrl.searchParams.get('download') !== '1'
  return new NextResponse(r.stream, {
    headers: {
      'Content-Type': b.mime,
      'Content-Length': String(r.blob.size),
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; ${bestandsnaam(b)}`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cross-Origin-Resource-Policy': 'same-site',
    },
  })
}
