/** Formattazione degli importi secondo il design system: "420,00 €", "−43,50 €". */

const MENO_TIPOGRAFICO = '−';

export type Lingua = 'it' | 'en';

const LOCALE: Record<Lingua, string> = { it: 'it-IT', en: 'en-IE' };

function formattatore(lingua: Lingua, valuta: string): Intl.NumberFormat {
  return new Intl.NumberFormat(LOCALE[lingua], {
    style: 'currency',
    useGrouping: 'always',
    currency: valuta,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function normalizza(testo: string): string {
  // Spazio unificatore stretto e normale diventano uno spazio semplice; meno ASCII diventa tipografico.
  return testo.replace(/[  ]/g, ' ').replace(/^-/, MENO_TIPOGRAFICO).replace(/-(?=\d)/, MENO_TIPOGRAFICO);
}

/** Importo in euro senza segno positivo esplicito. */
export function formattaEuro(valore: number, lingua: Lingua = 'it'): string {
  return normalizza(formattatore(lingua, 'EUR').format(azzeraMenoZero(valore)));
}

/** Importo con segno sempre scritto: "+12,00 €" o "−12,00 €". Lo zero resta senza segno. */
export function formattaEuroConSegno(valore: number, lingua: Lingua = 'it'): string {
  const v = azzeraMenoZero(valore);
  const base = formattaEuro(Math.abs(v), lingua);
  if (v > 0) return `+${base}`;
  if (v < 0) return `${MENO_TIPOGRAFICO}${base}`;
  return base;
}

export function formattaUsdc(micro: number, lingua: Lingua = 'it'): string {
  const n = new Intl.NumberFormat(LOCALE[lingua], { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' });
  return `${normalizza(n.format(micro / 1_000_000))} USDC`;
}

export function formattaData(iso: string, lingua: Lingua = 'it'): string {
  return new Intl.DateTimeFormat(LOCALE[lingua], { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Rome' }).format(new Date(iso));
}

/** Abbrevia un indirizzo per la visualizzazione: "GachaN…VxJq3". */
export function abbreviaIndirizzo(indirizzo: string, inizio = 6, fine = 5): string {
  if (indirizzo.length <= inizio + fine + 1) return indirizzo;
  return `${indirizzo.slice(0, inizio)}…${indirizzo.slice(-fine)}`;
}

function azzeraMenoZero(valore: number): number {
  return Object.is(valore, -0) || Math.abs(valore) < 0.005 ? 0 : valore;
}
