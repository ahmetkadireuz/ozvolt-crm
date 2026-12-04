This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Betalen: ABN AMRO + Tikkie Zakelijk

Environment variables (Vercel → Settings → Environment Variables, zie ook `.env.example`):

| Variabele | Betekenis |
|---|---|
| `BEDRIJF_IBAN` | Zakelijke ABN AMRO-rekening. Verplicht: zonder deze wordt er géén IBAN/betaal-QR getoond (fout in de log). |
| `BEDRIJF_BIC` | BIC voor de EPC-QR, standaard `ABNANL2A`. |
| `TIKKIE_API_KEY` | API-key van de app op developer.abnamro.com. |
| `TIKKIE_APP_TOKEN` | App-token uit Tikkie Zakelijk. |
| `TIKKIE_OMGEVING` | `sandbox` of `productie` (standaard). |

Werking:

- Bij **Factuur versturen** maakt het CRM automatisch een Tikkie voor het bedrag van die (deel)factuur
  (voorschot- en eindfactuur krijgen elk een eigen Tikkie). Mislukt dat, dan gaat de factuur zonder Tikkie de deur uit
  en komt er een melding.
- De Tikkie-link staat als "Betaal met Tikkie" in de mail, op de PDF (met QR) en in het klantportaal; IBAN + EPC-QR blijven als tweede optie.
- `POST /api/webhooks/tikkie` ontvangt betaalnotificaties; de betalingen worden altijd bij Tikkie zelf opgehaald.
  De dagelijkse cron (`/api/cron`) en "Status ophalen" op het factuurscherm controleren openstaande Tikkies als vangnet.
- Er wordt **geen** betaling in Moneybird geregistreerd: dat loopt via de bankkoppeling ABN AMRO → Moneybird.
- Instellingen → Boekhouding: "Test Tikkie-koppeling" en (eenmalig) "Tikkie-webhook activeren".

## Openbare pagina's en bedrijfsgegevens

Zonder login bereikbaar: `/voorwaarden`, `/privacy`, `/terugbetaling`, `/contact` (vereist door o.a. Rabo Smart Pay).
De footer met bedrijfsgegevens en links staat op `/login`, het klantportaal (incl. `/klant/login`) en de offerte-/factuurpagina.
Bedrijfsgegevens staan op één plek in `lib/bedrijf.ts`.

| Variabele | Betekenis |
|---|---|
| `BEDRIJF_ADRES` | Adres zoals getoond, bv. `Voorbeeldstraat 1, 1234 AB Plaats`. Leeg = geen adres tonen. |
| `BEDRIJF_TELEFOON` | Optioneel; standaard `+31 6 44 99 87 89`. |

### Demo-klant (Rabobank-beoordeling)

Instellingen → Boekhouding → "Demo-klant voor de Rabobank-beoordeling" maakt (idempotent) de klant
"Demo Rabobank Beoordeling" met project, geaccepteerde 50/50-offerte (nr. 0) en facturen `DEMO-001` (betaald) en `DEMO-002` (open).
Alles heeft `is_demo = TRUE`: nooit mailen, geen Tikkie, niet naar Moneybird, niet in dashboard/fiscaal/te-laat-meldingen.
"Portaallink maken" geeft een klantportaallink die je zelf doorstuurt.

## Betalen: Rabo Smart Pay (OnlineKassa)

Schakelaar `BETAAL_PROVIDER` = `overschrijving` (standaard: geen online knop, alleen IBAN + QR) of `rabo`.

**Tikkie wordt niet meer gebruikt.** In geen enkele stand worden nog nieuwe Tikkies gemaakt (niet bij versturen,
openen van portaal/PDF, splitsen of een bedragcorrectie; de knoppen zijn weg). Een al bestaande, nog geldige Tikkie
wordt nog getoond en via `/api/webhooks/tikkie` + de cron verwerkt. De Tikkie-code wordt later opgeruimd.

| Variabele | Betekenis |
|---|---|
| `BETAAL_PROVIDER` | `overschrijving` (standaard) of `rabo` |
| `RABO_SMARTPAY_OMGEVING` | `sandbox` (standaard) of `productie` |
| `RABO_SMARTPAY_REFRESH_TOKEN` | Refresh token uit het Smart Pay Dashboard |
| `RABO_SMARTPAY_SIGNING_KEY` | Signing key uit het Smart Pay Dashboard (webhook-handtekening) |
| `RABO_SMARTPAY_POI_ID` | Optioneel: alleen meldingen van dit verkooppunt accepteren |

Werking met `rabo`:

- Elke (deel)factuur heeft één vaste betaallink `/betalen/<token>` (portaal, mail, PDF, offertepagina).
- Pas bij **Betalen met iDEAL | Wero** maakt de server een Rabo-order voor het bedrag dat op dat moment op de factuur staat
  (tabel `betaalpogingen`, max. één actieve poging per factuur; dubbelklik hergebruikt de checkout).
- `POST /api/webhooks/rabo`: handtekening (HMAC-SHA512) + verloop + poiId gecontroleerd, resultaten opgehaald (ook vervolgpagina's),
  ook die handtekening gecontroleerd. Factuur op betaald alleen bij `COMPLETED` en betaald bedrag = bedrag van de poging = huidig factuurbedrag;
  anders een melding "Betaling wijkt af".
- Vangnet: terugkeer van de klant (returnUrl), knop "Status nagaan bij Rabo" op het factuurscherm en de dagelijkse cron.
- Openstaande Tikkies blijven via `/api/webhooks/tikkie` en de cron verwerkt (laat de Tikkie-env dus nog even staan).
- Diagnose: Instellingen → Boekhouding (blok Rabo Smart Pay) en `GET /api/bot/rabo`.
