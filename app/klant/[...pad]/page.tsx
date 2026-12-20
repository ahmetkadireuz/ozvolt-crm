import { notFound } from 'next/navigation'

// Onbekende pagina's in het klantportaal: 404 binnen de klantportaal-layout (met <html>/<body>),
// in plaats van de algemene 404 die onder de kale root-layout geen document heeft.
export default function OnbekendKlantPad() {
  notFound()
}
