/** Cambio euro/dollaro per giorno, con ripiego sull'ultimo giorno disponibile precedente. */
import { chiaveGiornoUtc } from './periodi.ts';

export type TabellaCambi = ReadonlyMap<string, number>; // "AAAA-MM-GG" → euro per 1 USD

export function cambioDelGiorno(cambi: TabellaCambi, iso: string): number {
  const giorno = chiaveGiornoUtc(iso);
  const esatto = cambi.get(giorno);
  if (esatto !== undefined) return esatto;
  let migliore: string | null = null;
  for (const chiave of cambi.keys()) {
    if (chiave <= giorno && (migliore === null || chiave > migliore)) migliore = chiave;
  }
  if (migliore === null) {
    // Nessun giorno precedente: si usa il primo disponibile, meglio di nessun valore.
    const primo = [...cambi.keys()].sort()[0];
    if (primo === undefined) throw new RangeError('Tabella dei cambi vuota');
    return cambi.get(primo)!;
  }
  return cambi.get(migliore)!;
}
