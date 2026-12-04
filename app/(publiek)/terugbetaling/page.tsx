import OpenbarePagina, { openbareMetadata } from '@/components/OpenbarePagina'
import { BEDRIJF_INFO } from '@/lib/bedrijf'

export const metadata = openbareMetadata('Terugbetalingsbeleid', 'Hoe en wanneer Ozvolt Elektrotechniek betalingen terugbetaalt.')

export default function TerugbetalingPagina() {
  return (
    <OpenbarePagina titel="Terugbetalingsbeleid">
      <p>
        Ozvolt Elektrotechniek levert diensten op maat (elektrotechnische werkzaamheden) en daarbij geleverde materialen.
        Betalingen lopen via facturen; u betaalt per factuur met iDEAL | Wero of per bankoverschrijving.
        Hieronder leest u wanneer u (een deel van) uw betaling terugkrijgt en hoe dat gaat.
      </p>

      <h2>1. Wanneer betalen wij terug?</h2>
      <ul>
        <li><strong>Dubbel of te veel betaald</strong> — bijvoorbeeld een factuur twee keer betaald, of een hoger bedrag dan gefactureerd. U krijgt het te veel betaalde volledig terug.</li>
        <li><strong>Opdracht geannuleerd vóór de start</strong> — heeft u een voorschot betaald en annuleert u de opdracht voordat wij met de werkzaamheden of de bestelling van maatwerkmaterialen zijn begonnen, dan betalen wij het voorschot terug, verminderd met aantoonbaar al gemaakte kosten (bijvoorbeeld speciaal voor u bestelde materialen die niet retour kunnen).</li>
        <li><strong>Herroeping door een consument</strong> — maakt u als consument gebruik van uw herroepingsrecht (zie de <a href="/voorwaarden#herroeping">algemene voorwaarden</a>), dan betalen wij alle ontvangen betalingen terug. Heeft u uitdrukkelijk gevraagd om binnen de bedenktijd te beginnen, dan betaalt u naar verhouding voor het werk dat al is uitgevoerd.</li>
        <li><strong>Minderwerk</strong> — valt het werk lager uit dan het betaalde voorschot (minderwerk), dan verrekenen wij dit met de eindfactuur of betalen wij het verschil terug.</li>
        <li><strong>Gegronde klacht</strong> — is een klacht gegrond en spreken wij een vergoeding of prijsverlaging af, dan betalen wij het afgesproken bedrag terug.</li>
      </ul>

      <h2>2. Hoe vraagt u een terugbetaling aan?</h2>
      <p>
        Stuur een e-mail naar <a href={`mailto:${BEDRIJF_INFO.emailFinancien}`}>{BEDRIJF_INFO.emailFinancien}</a> met het factuurnummer,
        de reden en het IBAN waarop u het geld wilt ontvangen (bij voorkeur de rekening waarmee u betaalde).
        Wij bevestigen uw verzoek binnen 5 werkdagen.
      </p>

      <h2>3. Hoe en binnen welke termijn?</h2>
      <ul>
        <li>Wij betalen terug via een bankoverschrijving naar de rekening waarmee u heeft betaald (bij een iDEAL | Wero-betaling is dat de rekening waarvan de betaling kwam), tenzij we samen iets anders afspreken.</li>
        <li>Een toegezegde terugbetaling voeren wij uit <strong>binnen 14 dagen</strong> na onze bevestiging. Bij herroeping door een consument gebeurt dit uiterlijk 14 dagen nadat u de herroeping heeft gemeld.</li>
        <li>Er zijn voor u geen kosten aan een terugbetaling verbonden.</li>
        <li>U ontvangt van ons een creditfactuur voor het terugbetaalde bedrag.</li>
      </ul>

      <h2>4. Geen terugbetaling</h2>
      <p>
        Voor werkzaamheden die volgens afspraak zijn uitgevoerd en opgeleverd en voor gebruikte of op maat
        bestelde materialen is geen terugbetaling mogelijk, tenzij er sprake is van een gegronde klacht of een
        garantiekwestie. Bij een garantiekwestie herstellen wij in de eerste plaats het gebrek kosteloos.
      </p>

      <h2>5. Vragen</h2>
      <p>
        Neem gerust <a href="/contact">contact</a> met ons op als u vragen heeft over een betaling of terugbetaling.
      </p>
    </OpenbarePagina>
  )
}
