import { BEDRIJF_INFO, bedrijfAdres, bedrijfTelefoon, telefoonLink } from '@/lib/bedrijf'

/** Tabel met handelsnaam, adres, KvK, btw en contact — voor de openbare pagina's */
export default function BedrijfGegevensBlok() {
  const adres = bedrijfAdres()
  const tel = bedrijfTelefoon()
  return (
    <table>
      <tbody>
        <tr><th>Handelsnaam</th><td>{BEDRIJF_INFO.naam} ({BEDRIJF_INFO.rechtsvorm})</td></tr>
        {adres && <tr><th>Adres</th><td>{adres}</td></tr>}
        <tr><th>KvK-nummer</th><td>{BEDRIJF_INFO.kvk}</td></tr>
        <tr><th>Btw-nummer</th><td>{BEDRIJF_INFO.btw}</td></tr>
        <tr><th>E-mail</th><td><a href={`mailto:${BEDRIJF_INFO.email}`}>{BEDRIJF_INFO.email}</a> (algemeen)<br /><a href={`mailto:${BEDRIJF_INFO.emailFinancien}`}>{BEDRIJF_INFO.emailFinancien}</a> (facturen en betalingen)</td></tr>
        <tr><th>Telefoon / WhatsApp</th><td><a href={telefoonLink(tel)}>{tel}</a></td></tr>
        <tr><th>Website</th><td><a href={BEDRIJF_INFO.website}>ozvoltelektro.nl</a></td></tr>
      </tbody>
    </table>
  )
}
