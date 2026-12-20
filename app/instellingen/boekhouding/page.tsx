export const dynamic = 'force-dynamic'
export const revalidate = 0

import type { Metadata } from 'next'
import { sql, formatEuro } from '@/lib/db'
import CopyKnop from './CopyKnop'
import TikkieBlok from './TikkieBlok'
import DemoBlok from './DemoBlok'
import RaboBlok from './RaboBlok'
import { raboOmgeving } from '@/lib/rabo-smartpay'
import { betaalProvider } from '@/lib/betalen'
import { demoKlantStatus } from '@/lib/demo'
import { tikkieAan, tikkieOmgeving, ensureTikkieKolommen } from '@/lib/tikkie'
import Icon from '@/components/Icon'
import SubTabs, { CIJFERS_TABS } from '@/components/SubTabs'
import { factuurCijfers } from '@/lib/factuur-cijfers'
import { leesBetaaltermijnen } from '@/lib/facturen'
import BetaaltermijnBlok from './BetaaltermijnBlok'
import { formatDatum } from '@/lib/tijd'

export const metadata: Metadata = { title: 'Boekhouding' }

const WEBHOOK_PATH = '/api/moneybird/webhook'

export default async function BoekhoudingPage() {
  const heeftToken = !!process.env.MONEYBIRD_API_TOKEN
  const heeftAdmin = !!process.env.MONEYBIRD_ADMIN_ID
  const gekoppeld = heeftToken && heeftAdmin
  const siteUrl = process.env.SITE_URL ?? 'https://portaal.ozvoltelektro.nl'
  const webhookUrl = siteUrl.replace(/\/$/, '') + WEBHOOK_PATH
  const tikkieWebhookUrl = siteUrl.replace(/\/$/, '') + '/api/webhooks/tikkie'
  const raboWebhookUrl = siteUrl.replace(/\/$/, '') + '/api/webhooks/rabo'
  const raboEnv = ['BETAAL_PROVIDER', 'BEDRIJF_IBAN', 'BEDRIJF_BIC', 'RABO_SMARTPAY_OMGEVING', 'RABO_SMARTPAY_REFRESH_TOKEN', 'RABO_SMARTPAY_SIGNING_KEY', 'RABO_SMARTPAY_POI_ID']
    .map(naam => ({ naam, aanwezig: !!process.env[naam] }))
  // Alleen of de variabele bestaat — nooit de waarde naar de browser
  const tikkieEnv = ['TIKKIE_API_KEY', 'TIKKIE_APP_TOKEN', 'TIKKIE_OMGEVING']
    .map(naam => ({ naam, aanwezig: !!process.env[naam] }))

  // Live status van Moneybird-koppeling testen
  let liveCheck: { ok: boolean; foutmelding?: string; aantal_open?: number } = { ok: false }
  if (gekoppeld) {
    try {
      const res = await fetch(
        `https://moneybird.com/api/v2/${process.env.MONEYBIRD_ADMIN_ID}/sales_invoices?filter=state:open`,
        { headers: { Authorization: `Bearer ${process.env.MONEYBIRD_API_TOKEN}` }, cache: 'no-store' },
      )
      if (res.ok) {
        const data = await res.json()
        liveCheck = { ok: true, aantal_open: Array.isArray(data) ? data.length : 0 }
      } else {
        liveCheck = { ok: false, foutmelding: `HTTP ${res.status}` }
      }
    } catch (err) {
      liveCheck = { ok: false, foutmelding: err instanceof Error ? err.message : String(err) }
    }
  }

  const demo = await demoKlantStatus().catch(() => null)
  // Tikkie-blok alleen zolang er nog openstaande (vóór de overstap verstuurde) Tikkies zijn
  await ensureTikkieKolommen()
  const openTikkies = Number((await sql`
    SELECT COUNT(*)::int AS n FROM facturen
    WHERE tikkie_token IS NOT NULL AND tikkie_betaald_op IS NULL AND status IN ('verstuurd', 'te_laat')
  `)[0]?.n ?? 0)

  // Synchronisatie-overzicht uit CRM (zonder demo-facturen)
  const [aantalCRM, gesyncteFacturen, betaaldRecent, fc, termijnen] = await Promise.all([
    sql`SELECT COUNT(*)::int AS n FROM facturen WHERE status IN ('verstuurd','te_laat','betaald') AND NOT is_demo`,
    sql`SELECT COUNT(*)::int AS n FROM facturen WHERE moneybird_id IS NOT NULL`,
    sql`
      SELECT f.id, f.factuurnummer, f.regels, f.btw_pct, f.bijgewerkt_op, kt.naam AS klant_naam
      FROM facturen f JOIN klanten kt ON kt.id = f.klant_id
      WHERE f.status = 'betaald' AND NOT f.is_demo
      ORDER BY f.bijgewerkt_op DESC NULLS LAST
      LIMIT 5
    `,
    // Openstaand: zelfde definitie als Cijfers en de facturenlijst (CRM is leidend, niet de
    // Moneybird-telling: facturen die nog niet in Moneybird staan, zoals F26012, tellen ook mee)
    factuurCijfers(),
    leesBetaaltermijnen(),
  ])
  const totaalCRM = aantalCRM[0]?.n ?? 0
  const totaalGesynct = gesyncteFacturen[0]?.n ?? 0

  function inclBtw(r: any) {
    const regels = Array.isArray(r.regels) ? r.regels : []
    const sub = regels.reduce((s: number, l: any) => s + Number(l.aantal) * Number(l.prijs), 0)
    return sub * (1 + Number(r.btw_pct ?? 21) / 100)
  }

  return (
    <div>
      <SubTabs tabs={CIJFERS_TABS} label="Boekhouding & cijfers" />
      <div className="topbar">
        <div>
          <h1 className="page-title">Boekhouding</h1>
          <p style={{ margin: 0, fontSize: '.78rem', color: 'var(--text-soft)' }}>
            Koppeling met Moneybird, je ABN AMRO-rekening en Tikkie.
          </p>
        </div>
      </div>

      {/* ── Status-kaart ── */}
      <div className="card" style={{ marginBottom: 16, borderLeft: `4px solid ${liveCheck.ok ? '#16a34a' : (gekoppeld ? '#ea580c' : '#94a3b8')}` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div style={{
            width: 44, height: 44, borderRadius: 10,
            background: liveCheck.ok ? 'rgba(45,138,78,.12)' : 'var(--surface-mute)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <Icon name={liveCheck.ok ? 'check-circle' : 'alert-circle'} size={26} style={{ color: liveCheck.ok ? '#16a34a' : 'var(--text-mute)' }} />
          </div>
          <div style={{ flex: 1, minWidth: 200 }}>
            <div style={{ fontWeight: 800, color: 'var(--text)', fontSize: '1.05rem' }}>
              {liveCheck.ok ? 'Moneybird is gekoppeld' : gekoppeld ? 'Moneybird configuratie aanwezig, maar API reageert niet' : 'Moneybird is nog niet gekoppeld'}
            </div>
            <div style={{ fontSize: '.82rem', color: 'var(--text-mute)', marginTop: 2 }}>
              {liveCheck.ok && `${liveCheck.aantal_open ?? 0} openstaande factu${(liveCheck.aantal_open ?? 0) === 1 ? 'ur' : 'ren'} in Moneybird.`}
              {!liveCheck.ok && gekoppeld && (liveCheck.foutmelding ?? 'API onbereikbaar')}
              {!gekoppeld && 'Voeg MONEYBIRD_API_TOKEN en MONEYBIRD_ADMIN_ID toe in Vercel.'}
            </div>
          </div>
          <a href="https://moneybird.com" target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm">
            <Icon name="external" size={16} />
            Open Moneybird
          </a>
        </div>
      </div>

      {/* ── Synchronisatie-overzicht ── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 24 }}>
        <div className="stat-card" style={{ borderLeft: '3px solid #1d4fa3' }}>
          <div className="stat-label">In CRM</div>
          <div className="stat-value" style={{ fontSize: '1.4rem' }}>{totaalCRM}</div>
          <div className="stat-sub">Verstuurde/betaalde facturen</div>
        </div>
        <div className="stat-card" style={{ borderLeft: '3px solid #16a34a' }}>
          <div className="stat-label">In Moneybird</div>
          <div className="stat-value" style={{ fontSize: '1.4rem', color: 'var(--tint-green)' }}>{totaalGesynct}</div>
          <div className="stat-sub">{totaalGesynct === totaalCRM ? 'Alles gesynchroniseerd' : `${totaalCRM - totaalGesynct} nog niet gesynct`}</div>
        </div>
        <div className="stat-card" style={{ borderLeft: '3px solid #7c3aed' }}>
          <div className="stat-label">Openstaand</div>
          <div className="stat-value" style={{ fontSize: '1.4rem', color: '#7c3aed' }}>
            {fc.open.aantal}
          </div>
          <div className="stat-sub">
            {formatEuro(fc.open.bedrag)} wacht op betaling
            {liveCheck.ok && ` · ${liveCheck.aantal_open ?? 0} open in Moneybird`}
          </div>
        </div>
      </div>

      <BetaaltermijnBlok standaard={termijnen.standaard} eind={termijnen.eind} />

      {/* ── Setup-stappen ── */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="section-label">Hoe het werkt</div>
        <p style={{ fontSize: '.86rem', color: 'var(--text-2)', lineHeight: 1.7, margin: '0 0 14px' }}>
          Elke betaalnota die je vanuit het CRM verstuurt komt automatisch in Moneybird terecht.
          Moneybird haalt jouw ABN AMRO-rekeningmutaties binnen via de PSD2-koppeling en matcht
          inkomende betalingen aan de factuur. Zodra de factuur in Moneybird op &quot;betaald&quot; springt,
          krijgt de factuur in dit CRM automatisch dezelfde status via een webhook.
        </p>
        <ol style={{ margin: 0, paddingLeft: 22, fontSize: '.86rem', color: 'var(--text)', lineHeight: 1.8 }}>
          <li>
            <strong>Moneybird gekoppeld</strong>: API-token en administratie-ID staan in Vercel.{' '}
            {gekoppeld ? <span style={{ color: '#16a34a', fontWeight: 700 }}>✓ Klaar</span> : <span style={{ color: '#ea580c', fontWeight: 700 }}>Nog instellen</span>}
          </li>
          <li>
            <strong>ABN AMRO koppelen in Moneybird</strong>: Moneybird → Administratie → Banken → Toevoegen → ABN AMRO.
            Volg de PSD2-stappen (inloggen bij ABN AMRO + machtiging). Vanaf dat moment komen je bank-transacties (ook Tikkie-betalingen)
            automatisch binnen in Moneybird.
          </li>
          <li>
            <strong>Webhook instellen in Moneybird</strong> (eenmalig): kopieer onderstaande URL en plak hem in
            Moneybird → Instellingen → Webhooks → Toevoegen. Vink minstens <em>payment_created</em> en{' '}
            <em>sales_invoice_updated</em> aan.
            <div style={{ marginTop: 8, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <code style={{ background: 'var(--surface-mute)', borderRadius: 6, padding: '6px 10px', fontSize: '.78rem', color: 'var(--text)', wordBreak: 'break-all', flex: '1 1 320px' }}>
                {webhookUrl}
              </code>
              <CopyKnop tekst={webhookUrl} />
            </div>
          </li>
        </ol>
      </div>

      {openTikkies > 0 && <TikkieBlok env={tikkieEnv} omgeving={tikkieOmgeving()} aan={tikkieAan()} webhookUrl={tikkieWebhookUrl} openTikkies={openTikkies} />}

      <RaboBlok env={raboEnv} omgeving={raboOmgeving()} provider={betaalProvider()} webhookUrl={raboWebhookUrl} />

      <DemoBlok bestaand={demo} />

      {/* ── Recent betaald ── */}
      <div className="card">
        <div className="section-label">Recent betaald</div>
        {betaaldRecent.length === 0 ? (
          <p style={{ fontSize: '.84rem', color: 'var(--text-soft)', margin: 0 }}>Nog geen betaalde facturen.</p>
        ) : (
          <div style={{ marginTop: 4 }}>
            {betaaldRecent.map((f: any) => (
              <div key={f.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '9px 0', borderBottom: '1px solid var(--line-soft)', fontSize: '.84rem' }}>
                <div>
                  <div style={{ fontWeight: 700, color: 'var(--text)' }}>{f.klant_naam}</div>
                  <div style={{ fontSize: '.74rem', color: 'var(--text-soft)' }}>{f.factuurnummer}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="mono" style={{ fontWeight: 700, color: 'var(--tint-green)' }}>{formatEuro(inclBtw(f))}</div>
                  {f.bijgewerkt_op && (
                    <div style={{ fontSize: '.72rem', color: 'var(--text-soft)' }}>
                      {formatDatum(f.bijgewerkt_op)}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
