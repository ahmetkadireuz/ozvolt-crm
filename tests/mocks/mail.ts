/* Test: er wordt nooit echt gemaild; de verzonden mails worden alleen bijgehouden. */
export * from '../../lib/mail'
export const verzonden: any[] = []
export async function sendMail(m: any): Promise<void> { verzonden.push(m) }
