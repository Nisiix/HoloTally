/** Inizio dei periodi dei limiti (giorno, settimana da lunedì, mese) nel fuso orario Europe/Rome. */
import type { PeriodoLimite } from './tipi.ts';

export const FUSO_PREDEFINITO = 'Europe/Rome';

interface PartiLocali {
  anno: number;
  mese: number; // 1-12
  giorno: number;
  giornoSettimana: number; // 1 = lunedì … 7 = domenica
}

function partiLocali(istante: Date, fuso: string): PartiLocali {
  const parti = new Intl.DateTimeFormat('en-US', {
    timeZone: fuso,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
  }).formatToParts(istante);
  const valore = (tipo: string) => parti.find((p) => p.type === tipo)?.value ?? '';
  const giorni = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return {
    anno: Number(valore('year')),
    mese: Number(valore('month')),
    giorno: Number(valore('day')),
    giornoSettimana: giorni.indexOf(valore('weekday')) + 1,
  };
}

/** Scarto in millisecondi tra l'ora locale del fuso e UTC in un dato istante. */
function scartoFuso(istante: number, fuso: string): number {
  const p = new Intl.DateTimeFormat('en-US', {
    timeZone: fuso,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(new Date(istante));
  const v = (t: string) => Number(p.find((x) => x.type === t)?.value);
  const comeUtc = Date.UTC(v('year'), v('month') - 1, v('day'), v('hour'), v('minute'), v('second'));
  return comeUtc - Math.floor(istante / 1000) * 1000;
}

/** Istante UTC della mezzanotte locale di una data del calendario nel fuso indicato. */
export function mezzanotteLocale(anno: number, mese: number, giorno: number, fuso = FUSO_PREDEFINITO): Date {
  const ipotesi = Date.UTC(anno, mese - 1, giorno);
  let istante = ipotesi - scartoFuso(ipotesi, fuso);
  // Secondo passaggio per i giorni del cambio d'ora.
  istante = ipotesi - scartoFuso(istante, fuso);
  return new Date(istante);
}

export function inizioPeriodo(periodo: PeriodoLimite, ora: Date, fuso = FUSO_PREDEFINITO): Date {
  const p = partiLocali(ora, fuso);
  if (periodo === 'mese') return mezzanotteLocale(p.anno, p.mese, 1, fuso);
  if (periodo === 'giorno') return mezzanotteLocale(p.anno, p.mese, p.giorno, fuso);
  const lunedi = new Date(Date.UTC(p.anno, p.mese - 1, p.giorno - (p.giornoSettimana - 1)));
  return mezzanotteLocale(lunedi.getUTCFullYear(), lunedi.getUTCMonth() + 1, lunedi.getUTCDate(), fuso);
}

/** Chiave "AAAA-MM" del mese locale di un istante. */
export function chiaveMese(iso: string, fuso = FUSO_PREDEFINITO): string {
  const p = partiLocali(new Date(iso), fuso);
  return `${p.anno}-${String(p.mese).padStart(2, '0')}`;
}

/** Chiave "AAAA-MM-GG" del giorno UTC, usata per il cambio del giorno. */
export function chiaveGiornoUtc(iso: string): string {
  return new Date(iso).toISOString().slice(0, 10);
}
