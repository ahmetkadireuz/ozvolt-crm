/* Test-vervanger voor lib/db.ts zonder database: elke `sql`-aanroep wordt alleen bijgehouden
   (en geeft een lege lijst terug). Voor tests die moeten aantonen dat er NIETS in de database
   gebeurt, bv. een webhook zonder geldige handtekening. */
export * from '../../lib/db'

export const sqlAanroepen: string[] = []

export function sql(strings: TemplateStringsArray, ..._values: unknown[]): any {
  sqlAanroepen.push(strings.join('?').replace(/\s+/g, ' ').trim())
  return Promise.resolve([])
}

export function sqlQuery(tekst: string, _params: unknown[] = []): any {
  sqlAanroepen.push(tekst)
  return Promise.resolve([])
}

export function resetSql() {
  sqlAanroepen.length = 0
}
