import type { MetadataRoute } from 'next'

// Alleen de openbare bedrijfspagina's mogen in zoekmachines; beheer, API, klantportaal
// en persoonlijke links (offerte, werkafspraak, betalen) niet.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/voorwaarden', '/privacy', '/terugbetaling', '/contact'],
        disallow: '/',
      },
    ],
  }
}
