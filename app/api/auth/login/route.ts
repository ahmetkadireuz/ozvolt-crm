import { NextRequest, NextResponse } from 'next/server'
import { ipUitHeaders } from '@/lib/security'
import { SESSIE_COOKIE, SESSIE_UREN, maakSessieToken, type SessionData } from '@/lib/sessie-kern'
import { authenticeer, registreerLogin, normaliseerGebruikersnaam, gebruikerBestaat, controleerEnvLogin } from '@/lib/gebruikers'
import {
  APPARAAT_COOKIE, APPARAAT_MAX_AGE, LIMIET_GEBRUIKER, beschrijfApparaat, beschrijfLocatie, controleerBlokkade,
  geldigApparaatId, isNieuwApparaat, maakApparaatId, registreerPoging, schrijfLoginLog,
} from '@/lib/login-beveiliging'
import { stuurPushMelding } from '@/lib/melding'

export const dynamic = 'force-dynamic'

const MAX_BODY = 10_000

function naarLogin(req: NextRequest, fout: 'invalid' | 'locked') {
  return NextResponse.redirect(new URL(`/login?error=${fout}`, req.url), 303)
}

export async function POST(req: NextRequest) {
  const ip = ipUitHeaders(req.headers)
  const ua = (req.headers.get('user-agent') ?? '').slice(0, 500)
  const bestaandApparaat = geldigApparaatId(req.cookies.get(APPARAAT_COOKIE)?.value)
  const apparaatId = bestaandApparaat ?? maakApparaatId()

  if (Number(req.headers.get('content-length') ?? '0') > MAX_BODY) return naarLogin(req, 'invalid')
  let gebruikersnaam = ''
  let wachtwoord = ''
  try {
    const formData = await req.formData()
    gebruikersnaam = normaliseerGebruikersnaam(formData.get('username')).slice(0, 100)
    const ww = formData.get('password')
    wachtwoord = typeof ww === 'string' ? ww : ''
  } catch {
    return naarLogin(req, 'invalid')
  }

  const log = (gelukt: boolean, reden: string, gebruiker_id?: number | null) =>
    schrijfLoginLog({ gebruiker_id, gebruikersnaam, ip, user_agent: ua, apparaat_id: apparaatId, gelukt, reden })

  // 1. Rate limit (IP en gebruikersnaam), vóór het controleren van het wachtwoord
  const blokkade = await controleerBlokkade({ ip, gebruikersnaam, apparaatId: bestaandApparaat })
  if (blokkade.geblokkeerd) {
    await log(false, blokkade.door === 'ip' ? 'geblokkeerd-ip' : 'geblokkeerd-gebruiker')
    return naarLogin(req, 'locked')
  }

  // 2. Wachtwoord controleren (met migratie bij de eerste login)
  let resultaat: Awaited<ReturnType<typeof authenticeer>>
  try {
    resultaat = await authenticeer(gebruikersnaam, wachtwoord)
  } catch (err) {
    console.error('[login] database niet bereikbaar', err)
    // Noodsleutel als de database (nog) niet werkt: alleen met de env-gegevens, als eigenaar zonder account
    if (await controleerEnvLogin(gebruikersnaam, wachtwoord)) resultaat = { ok: true, gebruiker: null, nood: true }
    else resultaat = { ok: false, reden: 'fout-wachtwoord' }
  }

  if (!resultaat.ok) {
    const aantal = await registreerPoging({ ip, gebruikersnaam, gelukt: false })
    await log(false, resultaat.reden, resultaat.gebruikerId ?? null)
    // Eén melding per reeks: precies bij het bereiken van de limiet, en alleen voor bestaande accounts
    if (aantal === LIMIET_GEBRUIKER) {
      const bestaat = await gebruikerBestaat(gebruikersnaam).catch(() => false)
        || gebruikersnaam === normaliseerGebruikersnaam(process.env.ADMIN_USER)
      if (bestaat) {
        await stuurPushMelding({
          titel: 'Beveiliging',
          bericht: `Veel mislukte inlogpogingen voor ${gebruikersnaam.slice(0, 50)}`,
          link: '/instellingen/beveiliging',
          soort: 'beveiliging',
        })
      }
    }
    return naarLogin(req, 'invalid')
  }

  // 3. Gelukt
  await registreerPoging({ ip, gebruikersnaam, gelukt: true })
  let sessie: SessionData
  let reden: string
  const g = resultaat.gebruiker
  if (g) {
    sessie = {
      loggedIn: true, user: g.gebruikersnaam, naam: g.naam, rol: g.rol,
      gebruiker_id: g.id, sessie_versie: g.sessie_versie, wijzigen: g.moet_wachtwoord_wijzigen,
    }
    reden = 'gemigreerd' in resultaat && resultaat.gemigreerd ? 'ok-gemigreerd' : 'ok'
    await registreerLogin(g.id).catch(err => console.error('[login] laatst_ingelogd_op', err))
  } else {
    sessie = { loggedIn: true, user: gebruikersnaam, rol: 'eigenaar' }
    reden = 'ok-noodsleutel'
  }

  const nieuwApparaat = await isNieuwApparaat(g?.id ?? null, gebruikersnaam, apparaatId)
  await log(true, reden, g?.id ?? null)
  if (nieuwApparaat) {
    await stuurPushMelding({
      titel: 'Nieuwe login',
      bericht: `Nieuwe login op het CRM: ${(g?.naam || gebruikersnaam).slice(0, 60)}, ${beschrijfApparaat(ua)}, ${beschrijfLocatie(req.headers, ip)}`,
      link: '/instellingen/beveiliging',
      soort: 'beveiliging',
    })
  }

  const res = NextResponse.redirect(new URL(sessie.wijzigen ? '/wachtwoord' : '/', req.url), 303)
  const veilig = process.env.NODE_ENV === 'production'
  res.cookies.set(SESSIE_COOKIE, await maakSessieToken(sessie), {
    httpOnly: true, secure: veilig, sameSite: 'lax', maxAge: 60 * 60 * SESSIE_UREN, path: '/',
  })
  res.cookies.set(APPARAAT_COOKIE, apparaatId, {
    httpOnly: true, secure: veilig, sameSite: 'lax', maxAge: APPARAAT_MAX_AGE, path: '/',
  })
  return res
}
