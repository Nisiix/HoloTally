import { computed } from 'vue';
import {
  abbreviaIndirizzo,
  formattaData,
  formattaEuro,
  formattaEuroConSegno,
  formattaUsdc,
} from '@holotally/core';
import { useLingua } from './useLingua.ts';

/** Formattazione degli importi e delle date con le funzioni di @holotally/core, nella lingua scelta. */
export function useFormato() {
  const { lingua } = useLingua();
  return computed(() => {
    const l = lingua.value;
    const locale = l === 'it' ? 'it-IT' : 'en-IE';
    return {
      numero: (n: number, decimali = 1) => new Intl.NumberFormat(locale, { maximumFractionDigits: decimali }).format(n),
      euro: (v: number) => formattaEuro(v, l),
      euroConSegno: (v: number) => formattaEuroConSegno(v, l),
      usdc: (micro: number) => formattaUsdc(micro, l),
      data: (iso: string) => formattaData(iso, l),
      percentuale: (quota: number) =>
        new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(quota),
      mese: (chiave: string) => {
        const [anno, mese] = chiave.split('-').map(Number);
        return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
          new Date(Date.UTC(anno ?? 1970, (mese ?? 1) - 1, 15)),
        );
      },
      indirizzo: (a: string) => abbreviaIndirizzo(a),
    };
  });
}
