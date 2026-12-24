export const dynamic = 'force-dynamic'

import { vereisSchrijvenActie } from '@/lib/autorisatie'
import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { sql } from '@/lib/db'
import { klantOpties } from '@/lib/klanten'
import { projectOpties, projectUitFormulier } from '@/lib/projecten'
import { actieveOfferte, getekendeOfferte, maakNieuweVersie, maakOfferteVoorProject, offerteNr } from '@/lib/offertes'
import { projectTitel } from '@/lib/project-opties'
import ProjectKiezer from '@/components/ProjectKiezer'
import Icon from '@/components/Icon'
import { Knop, KnopLink, Melding, SegmentKeuze } from '@/components/ui'
import s from '../[id]/editor.module.css'

export const metadata: Metadata = { title: 'Nieuwe offerte' }

const FOUTEN: Record<string, string> = {
  klant: 'Kies een klant of vul de naam van een nieuwe klant in.',
  project: 'Kies eerst een project, of maak in dezelfde stap een nieuw project aan.',
  versie: 'Er is geen nieuwe versie gemaakt: de huidige offerte is inmiddels getekend, vervallen of al vervangen.',
}

export default async function NieuweOffertePage({
  searchParams,
}: {
  searchParams: Promise<{ klant?: string; klus?: string; fout?: string }>
}) {
  const { klant: klantParam, klus: klusParam, fout } = await searchParams
  const klantId = parseInt(klantParam ?? '') || 0
  const klusId = parseInt(klusParam ?? '') || 0

  const projectRows = klusId
    ? await sql`
        SELECT k.id, k.type_werk, k.omschrijving, kt.id AS klant_id, kt.naam AS klant_naam
        FROM klussen k JOIN klanten kt ON kt.id = k.klant_id WHERE k.id = ${klusId}`
    : []
  const project: any = projectRows[0] ?? null
  const [actief, getekend] = project
    ? await Promise.all([actieveOfferte(project.id), getekendeOfferte(project.id)])
    : [null, null]
  const [projecten, klanten] = project ? [[], []] : await Promise.all([projectOpties(), klantOpties()])

  async function createOfferte(formData: FormData) {
    'use server'
    await vereisSchrijvenActie()
    const r = await projectUitFormulier(formData)
    if ('fout' in r) {
      const terug = formData.get('klus_id') ? `klus=${formData.get('klus_id')}&` : ''
      redirect(`/offertes/nieuw?${terug}fout=${r.fout}`)
    }
    const { klusId } = r

    // Eén actieve offerte per project: een tweede offerte wordt een nieuwe versie (na bevestiging)
    const lopend = await actieveOfferte(klusId)
    if (lopend) {
      if (parseInt(String(formData.get('nieuwe_versie') ?? '')) !== lopend.id) redirect(`/offertes/nieuw?klus=${klusId}`)
      let nieuwId = 0
      try {
        nieuwId = await maakNieuweVersie(lopend.id)
      } catch {
        redirect(`/offertes/nieuw?klus=${klusId}&fout=versie`)
      }
      redirect(`/offertes/${nieuwId}?msg=${encodeURIComponent(`Nieuwe versie gemaakt; ${offerteNr(lopend.offertenummer)} is vervangen.`)}`)
    }

    // Na tekenen loopt meerwerk via het project; een aparte offerte alleen na expliciete keuze
    if (!formData.get('toch_apart') && await getekendeOfferte(klusId)) redirect(`/offertes/nieuw?klus=${klusId}`)

    const id = await maakOfferteVoorProject(klusId, { betaling5050: formData.get('betaalplan') === '50_50' })
    redirect(`/offertes/${id}`)
  }

  const terugUrl = project ? `/klussen/${project.id}` : klantId ? `/klanten/${klantId}` : '/offertes'

  return (
    <div className={s.pagina}>
      <header className={s.kop}>
        <div style={{ minWidth: 0 }}>
          <Link href={terugUrl} className={s.terug}>
            <Icon name="arrow-left" size={14} /> {project ? `Project: ${projectTitel(project)} — ${project.klant_naam}` : klantId ? 'Klant' : 'Offertes'}
          </Link>
          <div className={s.titelRij}>
            <h1 className={s.titel}>Nieuwe offerte</h1>
          </div>
          <div className={s.sub}>Kies het project en het betaalplan; daarna vul je de regels in.</div>
        </div>
      </header>
      <div style={{ maxWidth: 640 }}>
        {fout && FOUTEN[fout] && <Melding soort="fout" style={{ marginBottom: 16 }}>{FOUTEN[fout]}</Melding>}

        <form action={createOfferte} className={`${s.kaart} ${s.stapel}`} style={{ gap: 18 }}>
          {project ? (
            <>
              <input type="hidden" name="klus_id" value={project.id} />
              <div>
                <h2 className={s.subKop}>Project</h2>
                <div className="zoeker-keuze">
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '.9375rem' }}>{project.klant_naam} — {projectTitel(project)}</div>
                    <div className={s.klein}>Project #{project.id} · de klant van de offerte is de klant van het project</div>
                  </div>
                  <KnopLink href={`/klussen/${project.id}`} soort="rustig">Open</KnopLink>
                </div>
              </div>

              {actief ? (
                <>
                  <input type="hidden" name="nieuwe_versie" value={actief.id} />
                  <Melding soort="waarschuwing" titel="Nieuwe versie maken?">
                    De huidige offerte {offerteNr(actief.offertenummer)} vervalt.
                    <div style={{ marginTop: 4 }}>
                      De nieuwe versie start als kopie (regels, uitgangspunten, opties en werkafspraken). De oude krijgt de status
                      &quot;Vervangen&quot; en kan door de klant niet meer getekend worden.
                    </div>
                  </Melding>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <Knop soort="primair" type="submit">Ja, nieuwe versie maken</Knop>
                    <KnopLink href={`/offertes/${actief.id}`} soort="secundair">Huidige offerte openen</KnopLink>
                    <KnopLink href={terugUrl} soort="tekst">Annuleren</KnopLink>
                  </div>
                </>
              ) : getekend ? (
                <>
                  <input type="hidden" name="toch_apart" value="1" />
                  <Melding soort="waarschuwing">
                    Dit project heeft al een getekende offerte ({offerteNr(getekend.offertenummer)}). Die blijft altijd staan;
                    meerwerk na tekenen leg je vast bij <strong>Meerwerk</strong> in het project.
                  </Melding>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <KnopLink href={`/klussen/${project.id}`} soort="primair">Naar project (meerwerk)</KnopLink>
                    <Knop soort="secundair" type="submit">Toch een aparte offerte maken</Knop>
                  </div>
                </>
              ) : (
                <>
                  <BetaalplanKeuze />
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <Knop soort="primair" type="submit">Offerte aanmaken</Knop>
                    <KnopLink href={terugUrl} soort="tekst">Annuleren</KnopLink>
                  </div>
                </>
              )}
            </>
          ) : (
            <>
              <h2 className={s.subKop} style={{ marginBottom: 0 }}>Bij welk project hoort de offerte?</h2>
              <ProjectKiezer projecten={projecten as any} klanten={klanten as any} klantId={klantId || null} />
              <BetaalplanKeuze />
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <Knop soort="primair" type="submit">Offerte aanmaken</Knop>
                <KnopLink href={terugUrl} soort="tekst">Annuleren</KnopLink>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  )
}

/** Betaalplan bij een nieuwe offerte; later te wijzigen op de offerte zolang er geen factuur verstuurd is. */
function BetaalplanKeuze() {
  return (
    <div>
      <SegmentKeuze
        label="Betaalplan"
        name="betaalplan"
        standaard="volledig"
        opties={[{ waarde: 'volledig', label: 'In één keer' }, { waarde: '50_50', label: '50/50' }]}
      />
      <p className={s.klein} style={{ marginTop: 6 }}>50/50: 50% bij start, 50% na oplevering. Later te wijzigen op de offerte zolang er geen factuur verstuurd is.</p>
    </div>
  )
}
