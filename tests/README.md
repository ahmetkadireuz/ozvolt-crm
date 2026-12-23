# Tests factuurnummering (PR #71)

Draaien tegen een **wegwerp-Postgres**, nooit tegen productie (de mock weigert neon.tech-URL's).
Moneybird, Rabo en Tikkie staan uit; mail wordt alleen bijgehouden, niet verstuurd.

```bash
# 1. Wegwerp-Postgres, bv. met docker
docker run --rm -d -p 54329:5432 -e POSTGRES_HOST_AUTH_METHOD=trust --name pgtest postgres:16

# 2. pg + tsx los installeren (niet in package.json)
mkdir -p /tmp/testdeps && (cd /tmp/testdeps && npm init -y >/dev/null && npm i pg tsx @types/pg)

# 3. Tests
TEST_DATABASE_URL=postgres://postgres@localhost:54329/postgres \
TSX_TSCONFIG_PATH=tests/tsconfig.json NODE_PATH=/tmp/testdeps/node_modules \
/tmp/testdeps/node_modules/.bin/tsx --test tests/factuurnummering.test.ts
```

`tests/tsconfig.json` vervangt `@/lib/db` (pg i.p.v. Neon), `@/lib/session` (altijd ingelogd) en
`@/lib/mail` (geen echte mail). De test wist het `public`-schema van de testdatabase.

## Beveiliging (PR beveiliging A)

```bash
# Accounts, login-migratie, rate limit, sessie-intrekking, meekijk, CSRF, 401 op alle beheer-routes, IDOR
TEST_DATABASE_URL=postgres://postgres@localhost:54329/postgres \
TSX_TSCONFIG_PATH=tests/tsconfig.beveiliging.json NODE_PATH=/tmp/testdeps/node_modules \
/tmp/testdeps/node_modules/.bin/tsx --test tests/beveiliging.test.ts

# Webhook-signaturen (Rabo, Tikkie, Moneybird), cron, bot, uploads, foutmeldingen — zonder database
TSX_TSCONFIG_PATH=tests/tsconfig.webhooks.json NODE_PATH=/tmp/testdeps/node_modules \
/tmp/testdeps/node_modules/.bin/tsx --test tests/webhooks.test.ts
```

`tsconfig.beveiliging.json` vervangt `@/lib/session` en `@/lib/klant-sessie` door instelbare mocks
(`zetTestSessie`, `zetTestKlant`); `tsconfig.webhooks.json` vervangt `@/lib/db` door een spion zonder database.

## Vandaag, Geld deze maand, Opvolgen en projectbord

```bash
TEST_DATABASE_URL=postgres://postgres@localhost:54329/postgres \
TSX_TSCONFIG_PATH=tests/tsconfig.json NODE_PATH=/tmp/testdeps/node_modules \
/tmp/testdeps/node_modules/.bin/tsx --test tests/vandaag.test.ts
```

Bewijst onder meer dat de maandcijfers van Vandaag per kwartaal exact gelijk zijn aan de CRM-omzet
van /fiscaal (kwartaalcontrole) en van `/api/bot/fiscaal` (één gedeelde functie: `lib/omzet.ts`).

## Schouwing → offerte

```bash
# Unit-tests (puur, geen database nodig)
TSX_TSCONFIG_PATH=tests/tsconfig.json NODE_PATH=/tmp/testdeps/node_modules \
/tmp/testdeps/node_modules/.bin/tsx --test tests/schouwing-offerte.test.ts

# Integratie (dossier-PATCH, voorstel, offerte maken/toevoegen) tegen de wegwerp-Postgres
TEST_DATABASE_URL=postgres://postgres@localhost:54329/postgres \
TSX_TSCONFIG_PATH=tests/tsconfig.json NODE_PATH=/tmp/testdeps/node_modules \
/tmp/testdeps/node_modules/.bin/tsx --test tests/schouwing-offerte-db.test.ts
```
