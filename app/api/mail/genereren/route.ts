import { NextRequest, NextResponse } from 'next/server'
import { requireSession } from '@/lib/session'
import Anthropic from '@anthropic-ai/sdk'
import { leesJson, tekst, MAX_OMSCHRIJVING } from '@/lib/validatie'
import { valideer } from '@/lib/invoer'

export async function POST(req: NextRequest) {
  const session = await requireSession()
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })

  const body = await leesJson(req, { maxBytes: 50_000 })
  if (!body.ok) return body.antwoord
  const v = valideer(() => ({
    klant_naam: tekst(body.data.klant_naam, { veld: 'Klantnaam', max: 200 }),
    klus_info: tekst(body.data.klus_info, { veld: 'Projectinfo', max: 1000 }),
    onderwerp: tekst(body.data.onderwerp, { veld: 'Onderwerp', max: 200 }),
    context: tekst(body.data.context, { veld: 'Context', max: MAX_OMSCHRIJVING }),
    toon: tekst(body.data.toon, { veld: 'Toon', max: 50 }),
  }))
  if (!v.ok) return v.antwoord
  const { klant_naam, klus_info, onderwerp, context, toon } = v.data

  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: 'AI niet ingesteld: voeg ANTHROPIC_API_KEY toe in Vercel' }, { status: 503 })
  }

  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

  const prompt = `Schrijf een professionele e-mail namens Ozvolt Elektrotechniek.

Bedrijfsinfo:
- Naam: Ozvolt Elektrotechniek
- Elektricien in Culemborg, Utrecht & omstreken
- NEN 1010, NEN 3140 en VCA gecertificeerd
- Email: financien@ozvoltelektro.nl

${klant_naam ? `Klant: ${klant_naam}` : ''}
${klus_info ? `Project: ${klus_info}` : ''}
Onderwerp: ${onderwerp || 'Niet opgegeven'}
Toon: ${toon}
${context ? `Extra context: ${context}` : ''}

Schrijf de mail in het Nederlands. Gebruik een professionele aanhef en afsluiting. Onderteken met "Met vriendelijke groet, Ahmed Öz / Ozvolt Elektrotechniek". Geef alleen de e-mailtekst terug, geen extra uitleg.`

  try {
    const message = await client.messages.create({
      model: 'claude-haiku-5-5',
      max_tokens: 600,
      messages: [{ role: 'user', content: prompt }],
    })
    const mail = message.content[0].type === 'text' ? message.content[0].text : ''
    return NextResponse.json({ mail })
  } catch (err: any) {
    console.error('[mail genereren]', err?.status ?? '', err?.message ?? err)
    return NextResponse.json({ error: 'Tekst genereren met AI is mislukt' }, { status: 500 })
  }
}
