import Link from 'next/link'
import type { Foto } from '@/lib/project-dossier'
import s from './editor.module.css'

/**
 * Intern blok in de offerte-editor: de foto's uit de schouwing als geheugensteun.
 * Alleen voor Ozvolt; ze gaan niet automatisch naar de klant (niet in PDF, portaal of mail).
 */
export default function SchouwingsFotos({ fotos, klusId }: { fotos: Foto[]; klusId: number }) {
  return (
    <details className={`${s.kaart} ${s.inklap}`}>
      <summary>Schouwingsfoto&apos;s<small>{fotos.length} · alleen voor Ozvolt, niet voor de klant</small></summary>
      <div className="pd-fotos">
        {fotos.map(f => (
          <figure key={f.url}>
            <a href={f.url} target="_blank" rel="noopener noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={f.url} alt={f.titel} loading="lazy" />
            </a>
            <figcaption><span>{f.titel}</span></figcaption>
          </figure>
        ))}
      </div>
      <p className={s.kaartUitleg} style={{ marginTop: 8 }}>
        Foto&apos;s beheren doe je in het <Link href={`/klussen/${klusId}`}>project</Link> (blok Schouwing).
      </p>
    </details>
  )
}
