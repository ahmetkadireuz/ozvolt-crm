export type RegelItem = {
  omschrijving: string
  beschrijving?: string
  aantal: number
  prijs: number
  btw: number
  /** Bewuste bedragcorrectie (meer-/minderwerk) op een voorschot- of eindfactuur; telt niet mee in de 50/50-controle */
  correctie?: boolean
  /** Intern (offertes): gekozen product uit de productlijst — nooit naar klant, PDF, mail of Moneybird */
  product_id?: number
  /** Intern (offertes): inkoopprijs ex btw op het moment van toevoegen — alleen voor de eigenaar */
  inkoop_ex?: number
  /** Intern (offertes): regel is gemaakt uit de schouwing — alleen het label "uit schouwing" in de editor, nooit naar klant, PDF, portaal of mail */
  bron?: 'schouwing'
}

/** Correctieregel van "Bedrag aanpassen (meer-/minderwerk)" op een gesplitste factuur. */
export function isCorrectieRegel(r: { correctie?: unknown } | null | undefined): boolean {
  return r?.correctie === true
}

/**
 * Rekent een nieuw termijnbedrag om naar de correctie (ex btw) die daarvoor nodig is.
 * basisEx = de factuur zonder correctieregel. Het bedrag ex btw is altijd op hele centen,
 * dus een ingevuld bedrag incl. btw kan een cent anders uitkomen (zie `incl`).
 */
export function termijnCorrectie(basisEx: number, btwPct: number, bedrag: number, inclBtw: boolean) {
  const r2 = (n: number) => Math.round(n * 100) / 100
  const ex = r2(inclBtw ? Number(bedrag) / (1 + Number(btwPct) / 100) : Number(bedrag))
  return { ex, incl: r2(ex * (1 + Number(btwPct) / 100)), correctie: r2(ex - r2(basisEx)) }
}

export function berekenTotalen(regels: RegelItem[], kortingBedrag: number, btwPct: number) {
  const subtotaal = regels.reduce((s, r) => s + Number(r.aantal) * Number(r.prijs), 0)
  // Korting nooit meer dan het subtotaal; bij een creditnota (negatief subtotaal) geen korting
  const korting = Math.max(0, Math.min(Number(kortingBedrag) || 0, subtotaal))
  const naTotaal = subtotaal - korting
  const btw = naTotaal * (Number(btwPct) / 100)
  const inclBtw = naTotaal + btw
  return { subtotaal, korting, naTotaal, btw, inclBtw }
}

/** 50/50-betaalplan: twee termijnen incl. btw die samen exact het totaal zijn. */
export function betaalplanTermijnen(inclBtw: number): [number, number] {
  const eerste = Math.round((Number(inclBtw) / 2) * 100) / 100
  return [eerste, Math.round((Number(inclBtw) - eerste) * 100) / 100]
}

/**
 * Het betaalplan (in één keer / 50-50) ligt vast zodra er een factuur bij de offerte de deur uit is
 * (verstuurd, betaald of in Moneybird). Geeft de reden terug, of null als het nog gewijzigd mag worden.
 */
export function betaalplanVergrendeld(offerte: { status?: string | null }, facturen: { status?: string | null; moneybird_id?: unknown; in_moneybird?: unknown; factuurnummer?: string }[]): string | null {
  if (offerte.status === 'vervangen') return 'deze offerte is vervangen door een nieuwere versie'
  const verstuurd = facturen.find(f => (f.status ?? 'concept') !== 'concept' || f.moneybird_id || f.in_moneybird)
  return verstuurd ? `factuur ${verstuurd.factuurnummer ?? ''} bij deze offerte is al verstuurd`.replace('  ', ' ') : null
}

export function formatEuro(n: number) {
  return new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' }).format(n)
}
