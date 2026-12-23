import { NextResponse } from 'next/server'
import { requireSession } from '@/lib/session'
import { isEigenaar, rolUitSessie, type Rol } from '@/lib/producten'

/** Pakketten zijn alleen voor de eigenaar (admin): geeft de rol, of een 401/403-antwoord. */
export async function eigenaarOf403(): Promise<{ rol: Rol } | { fout: NextResponse }> {
  const session = await requireSession()
  if (!session) return { fout: NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 }) }
  const rol = rolUitSessie(session)
  if (!isEigenaar(rol)) return { fout: NextResponse.json({ error: 'Alleen de eigenaar kan pakketten gebruiken' }, { status: 403 }) }
  return { rol }
}

export const parseId = (id: string) => (/^\d+$/.test(id) ? parseInt(id) : null)
