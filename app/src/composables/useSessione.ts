import { computed, reactive } from 'vue';
import { esci as esciDaAuth, leggiSessione, type UtenteSessione } from '../servizi/auth.ts';

interface StatoSessione {
  pronta: boolean;
  idUtente: string | null;
  email: string | null;
}

const stato = reactive<StatoSessione>({ pronta: false, idUtente: null, email: null });
let avvio: Promise<void> | null = null;

function aggiorna(utente: UtenteSessione | null): void {
  stato.idUtente = utente?.id ?? null;
  stato.email = utente?.email ?? null;
}

/** Rilegge la sessione dal Worker (cookie httpOnly); senza risposta l'utente risulta fuori. */
export function ricaricaSessione(): Promise<void> {
  avvio = leggiSessione()
    .then(aggiorna)
    .catch(() => aggiorna(null))
    .finally(() => {
      stato.pronta = true;
    });
  return avvio;
}

/** Legge la sessione una volta all'avvio (o la prima volta che serve alla guardia del router). */
export function avviaSessione(): Promise<void> {
  return avvio ?? ricaricaSessione();
}

export function useSessione() {
  return {
    pronta: computed(() => stato.pronta),
    autenticato: computed(() => stato.idUtente !== null),
    email: computed(() => stato.email),
    async esci(): Promise<void> {
      try {
        await esciDaAuth();
      } finally {
        aggiorna(null);
      }
    },
    /** Dopo l'eliminazione dell'account: il Worker ha già cancellato cookie e sessioni. */
    dimentica(): void {
      aggiorna(null);
    },
  };
}

/** Stato attuale senza reattività, per la guardia del router. */
export function statoSessione(): Readonly<StatoSessione> {
  return stato;
}

/** Solo per i test. */
export function impostaSessionePerTest(s: Partial<StatoSessione> | null): void {
  stato.pronta = true;
  stato.idUtente = s?.idUtente ?? null;
  stato.email = s?.email ?? null;
  avvio = Promise.resolve();
}
