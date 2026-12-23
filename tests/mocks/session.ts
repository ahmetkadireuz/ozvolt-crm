/* Test: altijd ingelogd als beheerder. */
export * from '../../lib/session'
export async function requireSession(): Promise<any> { return { ingelogd: true } }
