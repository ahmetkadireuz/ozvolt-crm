import { Fraunces, Inter } from 'next/font/google'

// Letters van de offertepagina voor de klant: Fraunces (schreef) voor koppen, Inter voor tekst.
// Gebruik `offerteFonts` als className op een wrapper rond <OfferteDocument>; de CSS leest
// de variabelen --font-fraunces en --font-inter.
const fraunces = Fraunces({ subsets: ['latin'], display: 'swap', variable: '--font-fraunces' })
const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-inter' })

export const offerteFonts = `${fraunces.variable} ${inter.variable}`
