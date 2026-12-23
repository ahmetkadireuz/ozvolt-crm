import OpenbarePagina, { openbareMetadata } from '@/components/OpenbarePagina'
import BedrijfGegevensBlok from '@/components/BedrijfGegevensBlok'
import { BEDRIJF_INFO } from '@/lib/bedrijf'

export const metadata = openbareMetadata('Algemene voorwaarden', 'Algemene voorwaarden van Ozvolt Elektrotechniek voor elektrotechnische werkzaamheden.')

export default function VoorwaardenPagina() {
  return (
    <OpenbarePagina titel="Algemene voorwaarden">
      <h2>1. Wie zijn wij</h2>
      <BedrijfGegevensBlok />
      <p>
        Ozvolt Elektrotechniek voert elektrotechnische installatiewerkzaamheden uit voor particulieren (consumenten)
        en bedrijven, zoals het aanleggen, uitbreiden en vervangen van installaties en groepenkasten, het plaatsen van
        laadpalen, het verhelpen van storingen en het uitvoeren van metingen en keuringen.
      </p>

      <h2>2. Toepasselijkheid</h2>
      <p>
        Deze voorwaarden gelden voor alle offertes, opdrachten en overeenkomsten van Ozvolt Elektrotechniek.
        Afwijkingen gelden alleen als ze schriftelijk (ook per e-mail of in het klantportaal) zijn afgesproken.
        Sommige bepalingen gelden alleen voor consumenten of alleen voor zakelijke opdrachtgevers; dat staat er dan bij.
      </p>

      <h2>3. Offerte en aanvaarding</h2>
      <ul>
        <li>Een offerte is 30 dagen geldig, tenzij in de offerte een andere termijn staat.</li>
        <li>De offerte is gebaseerd op de informatie en de situatie zoals die bij de opname bekend waren. Blijkt de situatie anders (bijvoorbeeld verborgen gebreken, asbest of een installatie die niet aan de normen voldoet), dan overleggen wij vóór we verder gaan.</li>
        <li>De overeenkomst komt tot stand zodra u de offerte online accepteert (met naam en handtekening), schriftelijk of per e-mail akkoord geeft, of ons laat beginnen met het werk.</li>
        <li>Prijzen voor particulieren zijn inclusief btw; prijzen voor zakelijke opdrachtgevers exclusief btw, tenzij anders vermeld.</li>
      </ul>

      <h2>4. Uitvoering</h2>
      <ul>
        <li>Wij voeren het werk goed en vakkundig uit volgens de geldende normen (waaronder NEN 1010 en NEN 3140).</li>
        <li>Een genoemde planning of opleverdatum is een streefdatum. Bij vertraging informeren wij u zo snel mogelijk.</li>
        <li>U zorgt dat wij op het afgesproken moment bij de werkplek kunnen, dat er stroom en water beschikbaar zijn en dat u ons informeert over bekende bijzonderheden (zoals leidingen in muren of vloeren).</li>
        <li>Na afloop leveren wij het werk op; waar van toepassing ontvangt u een opleverrapport of groepenverklaring.</li>
      </ul>

      <h2>5. Meer- en minderwerk</h2>
      <p>
        Wijzigingen of aanvullingen op de opdracht (meerwerk) voeren wij pas uit na uw akkoord, bij voorkeur vooraf
        en schriftelijk of via het klantportaal. Meerwerk wordt gerekend tegen de afgesproken prijs of, als die er niet is,
        tegen ons gangbare uurtarief en materiaalprijzen. Vervalt een deel van het werk (minderwerk), dan wordt dat verrekend.
        Is er geen tijd voor vooraf overleg (bijvoorbeeld bij een onveilige situatie), dan doen wij alleen het hoognodige
        en overleggen wij zo snel mogelijk.
      </p>

      <h2>6. Betaling</h2>
      <ul>
        <li>Bij grotere opdrachten werken wij met twee termijnen: <strong>50% voorschot</strong> bij opdracht of vóór de start van het werk en <strong>50% bij oplevering</strong>. Kleinere opdrachten worden na afloop in één keer gefactureerd. Wat geldt, staat in de offerte.</li>
        <li>De betaaltermijn is <strong>14 dagen</strong> na factuurdatum, tenzij op de factuur een andere termijn staat.</li>
        <li>U kunt betalen met <strong>iDEAL | Wero</strong> via de betaallink op de factuur of in het klantportaal, of per bankoverschrijving onder vermelding van het factuurnummer.</li>
        <li>Bent u te laat met betalen, dan sturen wij eerst een kosteloze herinnering met een nieuwe termijn van 14 dagen. Daarna kunnen wettelijke rente en incassokosten volgens de wet in rekening worden gebracht (voor consumenten volgens het Besluit vergoeding voor buitengerechtelijke incassokosten).</li>
        <li>Materialen blijven eigendom van Ozvolt Elektrotechniek tot de bijbehorende factuur volledig is betaald, voor zover ze niet al onlosmakelijk in uw installatie zijn verwerkt.</li>
      </ul>

      <h2>7. Garantie</h2>
      <ul>
        <li>Op ons werk (de uitvoering) geven wij <strong>12 maanden garantie</strong> na oplevering, tenzij in de offerte een andere termijn staat. Gebreken in die periode die door onze uitvoering zijn ontstaan, herstellen wij kosteloos.</li>
        <li>Op geleverde materialen en apparaten (zoals laadpalen) geldt de garantie van de fabrikant; wij helpen u bij het afhandelen daarvan.</li>
        <li>De garantie geldt niet bij onjuist gebruik, wijzigingen door anderen, overbelasting, blikseminslag of andere invloeden van buitenaf.</li>
        <li>Consumenten houden altijd hun wettelijke rechten: het werk moet voldoen aan wat u er redelijkerwijs van mag verwachten.</li>
      </ul>

      <h2>8. Aansprakelijkheid</h2>
      <ul>
        <li>Wij zijn aansprakelijk voor schade die het directe gevolg is van een tekortkoming in ons werk. Die aansprakelijkheid is beperkt tot het bedrag dat onze verzekering in dat geval uitkeert, of, als de verzekering niet uitkeert, tot het factuurbedrag van de opdracht (exclusief btw).</li>
        <li>Wij zijn niet aansprakelijk voor indirecte schade, zoals gevolgschade, gederfde winst of bedrijfsstilstand, behalve bij opzet of bewuste roekeloosheid.</li>
        <li>Wij zijn niet aansprakelijk voor gebreken in bestaande delen van de installatie waaraan wij niet hebben gewerkt, of voor schade door informatie die wij van u kregen en die onjuist bleek.</li>
        <li>Voor consumenten gelden deze beperkingen alleen voor zover de wet dat toestaat.</li>
      </ul>

      <h2>9. Klachten</h2>
      <p>
        Heeft u een klacht over het werk of een factuur, meld dit dan zo snel mogelijk, bij voorkeur binnen 14 dagen nadat
        u het gebrek ontdekte, per e-mail aan <a href={`mailto:${BEDRIJF_INFO.email}`}>{BEDRIJF_INFO.email}</a>. Wij bevestigen uw klacht
        binnen 5 werkdagen en streven naar een oplossing binnen 14 dagen. Een klacht schort uw betalingsverplichting
        alleen op voor het deel waarop de klacht betrekking heeft.
      </p>

      <h2 id="herroeping">10. Herroepingsrecht (alleen consumenten)</h2>
      <ul>
        <li>Sluit u als consument een overeenkomst op afstand of buiten onze bedrijfsruimte (bijvoorbeeld online of bij u thuis), dan mag u die binnen <strong>14 dagen</strong> zonder opgave van reden ontbinden. Meld dat per e-mail of via het <a href="https://www.rijksoverheid.nl/documenten/formulieren/2014/06/13/modelformulier-voor-herroeping" target="_blank" rel="noopener noreferrer">modelformulier voor herroeping</a>.</li>
        <li>Wilt u dat wij binnen de bedenktijd al beginnen, dan vragen wij u dat uitdrukkelijk te bevestigen. Herroept u daarna toch, dan betaalt u naar verhouding voor het werk dat al is uitgevoerd. Is het werk binnen de bedenktijd volledig uitgevoerd met uw uitdrukkelijke toestemming, dan vervalt het herroepingsrecht.</li>
        <li>Het herroepingsrecht geldt niet voor materialen die volgens uw specificaties zijn gemaakt of besteld (maatwerk), voor dringende reparaties waarvoor u ons zelf heeft gevraagd te komen, en voor materialen die na levering onlosmakelijk met andere zaken zijn vermengd of in de installatie zijn verwerkt.</li>
        <li>Terugbetaling na herroeping gaat volgens ons <a href="/terugbetaling">terugbetalingsbeleid</a>, uiterlijk binnen 14 dagen.</li>
      </ul>

      <h2>11. Annuleren</h2>
      <p>
        Annuleert u een opdracht buiten het herroepingsrecht om, dan kunnen wij de kosten in rekening brengen die we al
        hebben gemaakt (zoals bestelde materialen die niet retour kunnen en bestede uren). Een eventueel betaald voorschot
        verrekenen wij daarmee; het restant betalen wij terug.
      </p>

      <h2>12. Privacy</h2>
      <p>Hoe wij met uw gegevens omgaan, leest u in ons <a href="/privacy">privacy- en cookiebeleid</a>.</p>

      <h2>13. Toepasselijk recht</h2>
      <p>
        Op alle overeenkomsten is Nederlands recht van toepassing. Geschillen worden voorgelegd aan de bevoegde rechter;
        consumenten houden het recht om binnen een maand nadat wij ons hierop hebben beroepen, voor de wettelijk bevoegde rechter te kiezen.
      </p>
    </OpenbarePagina>
  )
}
