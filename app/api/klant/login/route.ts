import { NextRequest, NextResponse } from 'next/server'
import { valideerEnGebruikKlantToken, maakKlantSessie, veiligKlantPad, KLANT_COOKIE, SESSIE_DAGEN } from '@/lib/klant-sessie'
import { ipUitHeaders } from '@/lib/security'
import { controleerBlokkade, registreerPoging } from '@/lib/login-beveiliging'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const geenToegang = () => NextResponse.redirect(new URL('/klant/geen-toegang', req.url))
  const ip = ipUitHeaders(req.headers)

  // Rate limit per IP (20 mislukte pogingen per 15 minuten, daarna 15 minuten geblokkeerd)
  const blokkade = await controleerBlokkade({ ip, soort: 'klant' })
  if (blokkade.geblokkeerd) return geenToegang()

  const token = req.nextUrl.searchParams.get('token')
  if (!token || token.length > 200 || !/^[A-Za-z0-9_-]+$/.test(token)) {
    await registreerPoging({ ip, gelukt: false, soort: 'klant' })
    return geenToegang()
  }

  const klantId = await valideerEnGebruikKlantToken(token)
  if (!klantId) {
    await registreerPoging({ ip, gelukt: false, soort: 'klant' })
    return geenToegang()
  }
  await registreerPoging({ ip, gelukt: true, soort: 'klant' })

  // Eigen sessietoken (SESSIE_DAGEN); elke klik op de portaallink verlengt de sessie
  const sessieToken = await maakKlantSessie(klantId, SESSIE_DAGEN * 24)

  const naar = veiligKlantPad(req.nextUrl.searchParams.get('naar')) ?? '/klant/dashboard'
  const res = NextResponse.redirect(new URL(naar, req.url))
  res.cookies.set(KLANT_COOKIE, sessieToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: SESSIE_DAGEN * 86400,
    path: '/',
  })
  return res
}
