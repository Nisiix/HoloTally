/** Stripe finto per i test: registra le richieste e risponde con i dati preparati. */
import type { ClientStripe } from './stripe.ts';
import { ErroreStripe } from './stripe.ts';

export interface RichiestaStripe {
  metodo: string;
  percorso: string;
  parametri: Record<string, unknown> | undefined;
  idempotenza: string | undefined;
}

export function stripeFinto(risposte: Record<string, unknown | ((p: Record<string, unknown> | undefined) => unknown)>) {
  const richieste: RichiestaStripe[] = [];
  const client: ClientStripe = {
    async richiesta(metodo, percorso, parametri, opzioni) {
      richieste.push({ metodo, percorso, parametri: parametri as Record<string, unknown> | undefined, idempotenza: opzioni?.idempotenza });
      const chiave = `${metodo} ${percorso}`;
      if (!(chiave in risposte)) throw new ErroreStripe(404, 'invalid_request_error', 'resource_missing');
      const r = risposte[chiave];
      const valore = typeof r === 'function' ? (r as (p: unknown) => unknown)(parametri) : r;
      if (valore instanceof Error) throw valore;
      return valore as never;
    },
  };
  return { client, richieste };
}
