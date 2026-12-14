import { ref, shallowRef, type Ref, type ShallowRef } from 'vue';
import { codiceDa, type CodiceErrore } from '../servizi/errori.ts';

export type StatoRisorsa = 'caricamento' | 'vuoto' | 'errore' | 'pronto';

export interface Risorsa<T> {
  stato: Ref<StatoRisorsa>;
  dati: ShallowRef<T | null>;
  errore: Ref<CodiceErrore | null>;
  ricarica: () => Promise<void>;
}

export interface OpzioniRisorsa<T> {
  /** Quando i dati vanno mostrati come stato vuoto. */
  vuoto?: (dati: T) => boolean;
  /** false per non partire subito (es. dopo l'invio di un modulo). */
  immediata?: boolean;
}

/** Dati asincroni con i quattro stati dell'interfaccia (caricamento, vuoto, errore, successo). */
export function useRisorsa<T>(carica: () => Promise<T>, opzioni: OpzioniRisorsa<T> = {}): Risorsa<T> {
  const stato = ref<StatoRisorsa>('caricamento');
  const dati = shallowRef<T | null>(null);
  const errore = ref<CodiceErrore | null>(null);
  let richiesta = 0;

  async function ricarica(): Promise<void> {
    const questa = ++richiesta;
    stato.value = 'caricamento';
    errore.value = null;
    try {
      const risultato = await carica();
      if (questa !== richiesta) return;
      dati.value = risultato;
      stato.value = opzioni.vuoto?.(risultato) ? 'vuoto' : 'pronto';
    } catch (e) {
      if (questa !== richiesta) return;
      errore.value = codiceDa(e);
      stato.value = 'errore';
    }
  }

  if (opzioni.immediata !== false) void ricarica();
  return { stato, dati, errore, ricarica };
}
