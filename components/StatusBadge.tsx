export const STATUS_LABELS: Record<string, string> = {
  nieuw: 'Nieuw',
  in_behandeling: 'In behandeling',
  offerte_gestuurd: 'Offerte gestuurd',
  gepland: 'Gepland',
  afgerond: 'Afgerond',
  concept: 'Concept',
  gestuurd: 'Gestuurd',
  geaccepteerd: 'Geaccepteerd',
  verlopen: 'Verlopen',
  geweigerd: 'Geweigerd',
  vervangen: 'Vervangen',
  verstuurd: 'Verstuurd',
  betaald: 'Betaald',
  te_laat: 'Te laat',
  vervallen: 'Vervallen',
  terug_te_betalen: 'Terug te betalen',
}

export default function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`badge badge-${status}`}>
      {STATUS_LABELS[status] ?? status}
    </span>
  )
}
