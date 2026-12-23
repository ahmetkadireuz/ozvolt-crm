import { NextRequest, NextResponse } from 'next/server'
import { requireSession } from '@/lib/session'
import { sendMail, mailFoutTekst } from '@/lib/mail'
import { escapeHtml } from '@/lib/tekst'
import { logVerzending } from '@/lib/verzendlog'
import { leesJson, tekst, email } from '@/lib/validatie'
import { valideer } from '@/lib/invoer'

export async function POST(req: NextRequest) {
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })

  const body = await leesJson(req, { maxBytes: 100_000 })
  if (!body.ok) return body.antwoord
  if (!body.data.naar || !body.data.onderwerp || !body.data.inhoud) return NextResponse.json({ error: 'Verplichte velden ontbreken' }, { status: 400 })
  const v = valideer(() => ({
    naar: email(body.data.naar, { veld: 'Ontvanger', verplicht: true }),
    // Geen regeleinden in het onderwerp (header-injectie)
    onderwerp: tekst(body.data.onderwerp, { veld: 'Onderwerp', max: 200, verplicht: true }).replace(/[\r\n]+/g, ' '),
    inhoud: tekst(body.data.inhoud, { veld: 'Inhoud', max: 20_000, verplicht: true }),
  }))
  if (!v.ok) return v.antwoord
  const { naar, onderwerp, inhoud } = v.data

  try {
    await sendMail({
      to: naar,
      subject: onderwerp,
      // Platte tekst uit het tekstvak: escapen, alleen regeleinden worden <br>
      html: escapeHtml(inhoud).replace(/\r?\n/g, '<br>'),
    })
  } catch (err) {
    console.error('[mail/versturen]', err)
    const fout = mailFoutTekst(err)
    await logVerzending({ soort: 'mail', refId: null, ok: false, ontvanger: naar, fout })
    return NextResponse.json({ error: fout, naar }, { status: 502 })
  }
  await logVerzending({ soort: 'mail', refId: null, ok: true, ontvanger: naar })
  return NextResponse.json({ ok: true, naar })
}
