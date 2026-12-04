import { Outfit, JetBrains_Mono } from 'next/font/google'

// Letters van de offertepagina voor de klant, gelijk aan de website (ozvoltelektro.nl):
// Outfit voor alles, JetBrains Mono voor de kleine labels.
// Gebruik `offerteFonts` als className op een wrapper rond <OfferteDocument>; de CSS leest
// de variabelen --font-outfit en --font-mono.
const outfit = Outfit({ subsets: ['latin'], display: 'swap', variable: '--font-outfit' })
const mono = JetBrains_Mono({ subsets: ['latin'], display: 'swap', variable: '--font-mono', preload: false })

export const offerteFonts = `${outfit.variable} ${mono.variable}`
