import { NextResponse } from 'next/server'
import { vereisEigenaar } from '@/lib/autorisatie'
import nodemailer from 'nodemailer'

export async function GET() {
  // SMTP-instellingen zijn beheer: alleen de eigenaar (meekijk ziet geen instellingen/secrets)
  const a = await vereisEigenaar()
  if ('fout' in a) return a.fout

  const config = {
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    user: process.env.SMTP_USER,
    fromName: process.env.SMTP_FROM_NAME,
    hasPass: !!process.env.SMTP_PASS,
    siteUrl: process.env.SITE_URL,
  }

  // Probeer verbinding
  try {
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
      tls: { rejectUnauthorized: false },
    })

    await transporter.verify()
    return NextResponse.json({ ok: true, message: 'SMTP verbinding geslaagd ✅', config })
  } catch (err: any) {
    // Geen ruwe servermelding in het antwoord (kan hostnamen/serverantwoorden bevatten); wel de foutcode
    console.error('[mail test]', err?.code ?? '', err?.message ?? err)
    const code = typeof err?.code === 'string' ? err.code : null
    const error = code === 'EAUTH'
      ? 'Inloggen op de mailserver mislukt — controleer SMTP_USER en SMTP_PASS'
      : code && /^(ECONNECTION|ETIMEDOUT|ESOCKET|EDNS|ECONNREFUSED)$/.test(code)
        ? 'Geen verbinding met de mailserver — controleer SMTP_HOST/SMTP_PORT'
        : 'SMTP-verbinding mislukt'
    return NextResponse.json({
      ok: false,
      error,
      code,
      config,
    })
  }
}
