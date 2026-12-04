import OpenbarePagina, { openbareMetadata } from '@/components/OpenbarePagina'
import BedrijfGegevensBlok from '@/components/BedrijfGegevensBlok'

export const metadata = openbareMetadata('Contact', 'Contactgegevens van Ozvolt Elektrotechniek: adres, KvK, btw, e-mail en telefoon.')

export default function ContactPagina() {
  return (
    <OpenbarePagina titel="Contact" metVersie={false}>
      <p>
        Ozvolt Elektrotechniek verzorgt elektrotechnische installaties voor particulieren en bedrijven:
        groepenkasten, aanleg en uitbreiding van installaties, laadpalen, storingen, metingen en keuringen.
      </p>
      <BedrijfGegevensBlok />
      <h2>Bereikbaarheid</h2>
      <p>
        U kunt ons bellen, appen of mailen. Wij reageren op werkdagen in de regel binnen één werkdag.
        Voor vragen over een factuur of betaling mailt u bij voorkeur naar het financiële adres hierboven,
        met het factuurnummer erbij.
      </p>
      <h2>Klachten</h2>
      <p>
        Niet tevreden? Laat het ons weten via e-mail. Wij bevestigen uw klacht binnen 5 werkdagen en
        streven ernaar binnen 14 dagen met een inhoudelijke reactie of oplossing te komen. Zie ook
        onze <a href="/voorwaarden">algemene voorwaarden</a>.
      </p>
    </OpenbarePagina>
  )
}
