import OpenbarePagina, { openbareMetadata } from '@/components/OpenbarePagina'
import BedrijfGegevensBlok from '@/components/BedrijfGegevensBlok'
import { BEDRIJF_INFO } from '@/lib/bedrijf'

export const metadata = openbareMetadata('Privacy- en cookiebeleid', 'Hoe Ozvolt Elektrotechniek omgaat met persoonsgegevens en cookies.')

export default function PrivacyPagina() {
  return (
    <OpenbarePagina titel="Privacy- en cookiebeleid">
      <p>
        Ozvolt Elektrotechniek gaat zorgvuldig om met uw persoonsgegevens en houdt zich aan de Algemene
        verordening gegevensbescherming (AVG). In dit beleid leest u welke gegevens wij verwerken, waarom,
        hoe lang en welke rechten u heeft.
      </p>

      <h2>1. Wie is verantwoordelijk?</h2>
      <BedrijfGegevensBlok />

      <h2>2. Welke gegevens verwerken wij?</h2>
      <ul>
        <li>Naam, adres en (installatie)adres, e-mailadres en telefoonnummer;</li>
        <li>bij zakelijke klanten: bedrijfsnaam, KvK- en btw-nummer en contactpersoon;</li>
        <li>gegevens over de opdracht: offertes, werkafspraken, foto&apos;s en metingen van de installatie, opleverrapporten;</li>
        <li>factuur- en betaalgegevens: factuurbedragen, betaalstatus, en bij een betaling via iDEAL | Wero of overschrijving de naam en het IBAN van de betaler;</li>
        <li>uw handtekening en naam bij het online akkoord op een offerte of werkafspraak, met datum en tijdstip;</li>
        <li>technische gegevens die nodig zijn om het klantportaal veilig te laten werken (sessiecookie, IP-adres in serverlogs).</li>
      </ul>

      <h2>3. Waarvoor gebruiken wij uw gegevens?</h2>
      <table>
        <thead><tr><th>Doel</th><th>Grondslag</th></tr></thead>
        <tbody>
          <tr><td>Offerte opstellen, opdracht plannen en uitvoeren, contact over de opdracht</td><td>Uitvoering van de overeenkomst</td></tr>
          <tr><td>Factureren, betalingen verwerken en terugbetalen</td><td>Uitvoering van de overeenkomst</td></tr>
          <tr><td>Administratie en belastingaangifte</td><td>Wettelijke verplichting</td></tr>
          <tr><td>Opleverrapporten, keuringen en garantie</td><td>Uitvoering van de overeenkomst / wettelijke verplichting</td></tr>
          <tr><td>Toegang tot het klantportaal beveiligen</td><td>Gerechtvaardigd belang</td></tr>
        </tbody>
      </table>
      <p>Wij gebruiken uw gegevens niet voor reclame van derden en verkopen ze nooit door. Er vindt geen geautomatiseerde besluitvorming plaats.</p>

      <h2>4. Met wie delen wij gegevens?</h2>
      <p>Wij schakelen een aantal dienstverleners (verwerkers) in. Met hen zijn afspraken gemaakt om uw gegevens te beschermen; zij gebruiken ze alleen voor ons.</p>
      <ul>
        <li><strong>Moneybird</strong> — boekhouding en facturen;</li>
        <li><strong>Rabobank</strong> (Rabo Smart Pay) — verwerking van iDEAL | Wero-betalingen en ons zakelijk betaalverkeer;</li>
        <li><strong>Vercel</strong> — hosting van het klantportaal;</li>
        <li><strong>Neon</strong> — database waarin klant- en opdrachtgegevens zijn opgeslagen;</li>
        <li>onze e-mailprovider, voor het versturen van offertes, facturen en berichten.</li>
      </ul>
      <p>
        Sommige van deze partijen verwerken gegevens (ook) buiten de Europese Economische Ruimte. Dat gebeurt alleen
        met passende waarborgen, zoals de standaardcontractbepalingen van de Europese Commissie.
        Daarnaast verstrekken wij gegevens aan de Belastingdienst of andere instanties als de wet dat verplicht.
      </p>

      <h2>5. Hoe lang bewaren wij uw gegevens?</h2>
      <ul>
        <li>Facturen, offertes en de bijbehorende administratie: <strong>7 jaar</strong> (fiscale bewaarplicht).</li>
        <li>Opleverrapporten en meetgegevens van installaties: zolang de garantie- en aansprakelijkheidstermijnen lopen, maximaal 7 jaar na oplevering.</li>
        <li>Offertes die niet tot een opdracht leiden: maximaal 2 jaar.</li>
        <li>Toegangslinks en sessies van het klantportaal: maximaal 1 jaar.</li>
      </ul>

      <h2>6. Uw rechten</h2>
      <p>
        U heeft het recht op inzage, correctie, verwijdering, beperking van de verwerking, gegevensoverdraagbaarheid
        en bezwaar. Stuur uw verzoek naar <a href={`mailto:${BEDRIJF_INFO.email}`}>{BEDRIJF_INFO.email}</a>; wij reageren binnen
        één maand. Gegevens die wij wettelijk moeten bewaren, kunnen wij pas na afloop van de bewaartermijn verwijderen.
        Bent u het niet eens met hoe wij met uw gegevens omgaan, dan kunt u een klacht indienen bij de
        Autoriteit Persoonsgegevens (autoriteitpersoonsgegevens.nl).
      </p>

      <h2>7. Beveiliging</h2>
      <p>
        Wij nemen passende technische en organisatorische maatregelen: versleutelde verbindingen (https), toegang
        tot het beheersysteem alleen met wachtwoord, persoonlijke en willekeurige toegangslinks voor het klantportaal,
        en zo min mogelijk gegevens per pagina.
      </p>

      <h2 id="cookies">8. Cookies</h2>
      <p>
        Het klantportaal gebruikt alleen <strong>functionele cookies</strong> die nodig zijn om de site te laten werken:
      </p>
      <table>
        <thead><tr><th>Cookie</th><th>Doel</th><th>Bewaartermijn</th></tr></thead>
        <tbody>
          <tr><td>ozvolt_klant</td><td>Houdt u ingelogd in het klantportaal nadat u uw persoonlijke link heeft geopend</td><td>Maximaal 1 jaar</td></tr>
          <tr><td>ozvolt_crm_session</td><td>Inlogsessie van de beheerder (niet voor klanten)</td><td>Sessie</td></tr>
        </tbody>
      </table>
      <p>
        Wij gebruiken geen analytische, tracking- of advertentiecookies. Daarom vragen wij ook geen toestemming
        voor cookies. Bij het betalen via iDEAL | Wero gaat u naar de betaalpagina van de Rabobank of uw eigen bank;
        daar gelden de privacy- en cookieregels van die partij.
      </p>

      <h2>9. Wijzigingen</h2>
      <p>Wij kunnen dit beleid aanpassen. De meest actuele versie staat altijd op deze pagina, met de versiedatum bovenaan.</p>
    </OpenbarePagina>
  )
}
