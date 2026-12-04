import { Outfit } from 'next/font/google'

// Letter van de offertepagina voor de klant, gelijk aan de website (ozvoltelektro.nl): Outfit,
// ook voor de kleine labels. Gebruik `offerteFonts` als className op een wrapper rond
// <OfferteDocument>; de CSS leest de variabele --font-outfit.
const outfit = Outfit({ subsets: ['latin'], display: 'swap', variable: '--font-outfit' })

export const offerteFonts = outfit.variable
