import { computed, reactive } from 'vue';
import { REGOLE_PIANO, type Piano } from '@holotally/core';
import { leggiAbbonamento, leggiPiano, leggiProAttivo } from '../servizi/dati.ts';
import type { Abbonamento } from '../servizi/modelli.ts';

const stato = reactive({
  piano: 'free' as Piano,
  proAttivo: false,
  abbonamento: null as Abbonamento | null,
  /** Account di test del manutentore (impostato solo nel database) e il suo interruttore "Pro di prova". */
  accountTest: false,
  proForzato: false,
  caricato: false,
});
let inCorso: Promise<void> | null = null;

/** Piano dell'utente (con lo stato dell'account di test), interruttore `pro_attivo` e abbonamento (`/api/dati`), con cache. */
export function usePiano() {
  async function carica(forza = false): Promise<void> {
    if (stato.caricato && !forza) return;
    if (inCorso && !forza) return inCorso;
    inCorso = (async () => {
      const [piano, proAttivo, abbonamento] = await Promise.all([leggiPiano(), leggiProAttivo(), leggiAbbonamento()]);
      stato.piano = piano.piano;
      stato.accountTest = piano.accountTest;
      stato.proForzato = piano.proForzato;
      stato.proAttivo = proAttivo;
      stato.abbonamento = abbonamento;
      stato.caricato = true;
    })().finally(() => {
      inCorso = null;
    });
    return inCorso;
  }

  return {
    piano: computed(() => stato.piano),
    pro: computed(() => stato.piano === 'pro'),
    proAttivo: computed(() => stato.proAttivo),
    abbonamento: computed(() => stato.abbonamento),
    accountTest: computed(() => stato.accountTest),
    proForzato: computed(() => stato.proForzato),
    regole: computed(() => REGOLE_PIANO[stato.piano]),
    carica,
  };
}

/** Solo per i test e dopo l'uscita. */
export function azzeraPiano(piano: Piano = 'free'): void {
  stato.piano = piano;
  stato.proAttivo = false;
  stato.abbonamento = null;
  stato.accountTest = false;
  stato.proForzato = false;
  stato.caricato = piano !== 'free';
}
