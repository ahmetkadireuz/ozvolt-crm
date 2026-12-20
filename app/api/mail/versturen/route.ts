import { NextRequest, NextResponse } from 'next/server'
import { requireSession } from '@/lib/session'
import { sendMail, mailFoutTekst } from '@/lib/mail'
import { escapeHtml } from '@/lib/tekst'
import { logVerzending } from '@/lib/verzendlog'

export async function POST(req: NextRequest) {
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })

  const { naar, onderwerp, inhoud } = await req.json()
  if (!naar || !onderwerp || !inhoud) return NextResponse.json({ error: 'Verplichte velden ontbreken' }, { status: 400 })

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
