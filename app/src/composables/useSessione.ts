import { computed, reactive } from 'vue';
import type { Session } from '@supabase/supabase-js';
import { serviziConfigurati, supabase } from '../servizi/supabase.ts';

interface StatoSessione {
  pronta: boolean;
  idUtente: string | null;
  email: string | null;
}

const stato = reactive<StatoSessione>({ pronta: false, idUtente: null, email: null });
let avvio: Promise<void> | null = null;

function aggiorna(sessione: Session | null): void {
  stato.idUtente = sessione?.user.id ?? null;
  stato.email = sessione?.user.email ?? null;
}

/** Legge la sessione salvata e ascolta i cambi (accesso, uscita, rinnovo del token). */
export function avviaSessione(): Promise<void> {
  if (avvio) return avvio;
  if (!serviziConfigurati()) {
    stato.pronta = true;
    avvio = Promise.resolve();
    return avvio;
  }
  avvio = supabase()
    .then(async (client) => {
      client.auth.onAuthStateChange((_evento, sessione) => aggiorna(sessione));
      const { data } = await client.auth.getSession();
      aggiorna(data.session);
    })
    .catch(() => aggiorna(null))
    .finally(() => {
      stato.pronta = true;
    });
  return avvio;
}

export function useSessione() {
  return {
    pronta: computed(() => stato.pronta),
    autenticato: computed(() => stato.idUtente !== null),
    email: computed(() => stato.email),
    configurato: computed(() => serviziConfigurati()),
    async esci(): Promise<void> {
      if (serviziConfigurati()) await (await supabase()).auth.signOut();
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
