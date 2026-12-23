/* Test-vervanger voor lib/db.ts: dezelfde `sql`-tagged-template, maar tegen een gewone (wegwerp-)Postgres
   via `pg` (TEST_DATABASE_URL). Nooit tegen productie gebruiken: de tests weigeren een neon.tech-URL. */
import { Pool, types } from 'pg'
export * from '../../lib/db'

// Zoals de Neon-driver: DATE als 'JJJJ-MM-DD'-tekst, NUMERIC als tekst
types.setTypeParser(1082, (v: string) => v)

const url = process.env.TEST_DATABASE_URL ?? ''
if (!url || /neon\.tech|vercel|amazonaws/i.test(url)) throw new Error('TEST_DATABASE_URL ontbreekt of wijst naar een echte database')
export const pool = new Pool({ connectionString: url, max: 10 })

export function sql(strings: TemplateStringsArray, ...values: unknown[]): any {
  let tekst = strings[0]
  for (let i = 0; i < values.length; i++) tekst += `$${i + 1}` + strings[i + 1]
  const p = pool.query(tekst, values as any[]).then(r => r.rows)
  return p
}
