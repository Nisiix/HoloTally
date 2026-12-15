/**
 * Errori del livello dati. I trigger sollevano RAISE(ABORT, '<codice>') con gli stessi codici
 * delle eccezioni Postgres di oggi; qui diventano un `ErroreDati` con il codice, che lo strato HTTP
 * traduce nella risposta `{ errore: { codice } }` già compresa dall'app.
 */

/** Sottoinsieme di CODICI_ERRORE dell'app (app/src/servizi/errori.ts) che nasce dal database. */
export type CodiceErroreDati =
  | 'non_autenticato'
  | 'input_non_valido'
  | 'limite_wallet'
  | 'numero_limiti'
  | 'limite_solo_pro'
  | 'pro_non_attivo'
  | 'prova_gia_usata'
  | 'wallet_duplicato'
  | 'non_trovato'
  | 'numero_massimo';

/** Codici sollevati dai trigger di worker/migrations. */
export const CODICI_TRIGGER = ['limite_wallet', 'numero_limiti', 'limite_solo_pro', 'numero_massimo'] as const;

export class ErroreDati extends Error {
  readonly codice: CodiceErroreDati;
  /** Per `limite_wallet` e `numero_massimo`: numero massimo del piano (in Postgres era l'hint). */
  readonly massimo: number | null;

  constructor(codice: CodiceErroreDati, opzioni: { massimo?: number; causa?: unknown } = {}) {
    super(codice, opzioni.causa === undefined ? undefined : { cause: opzioni.causa });
    this.name = 'ErroreDati';
    this.codice = codice;
    this.massimo = opzioni.massimo ?? null;
  }
}

const RE_TRIGGER = new RegExp(`\\b(${CODICI_TRIGGER.join('|')})\\b`);

/**
 * Converte un errore di D1 in `ErroreDati` quando ha un significato per l'utente:
 * codice di un trigger, vincolo unique (solo dove indicato), CHECK, NOT NULL o chiave esterna.
 * Gli altri errori passano invariati: per l'utente restano un errore interno senza dettagli.
 */
export function traduciErrore(e: unknown, opzioni: { duplicato?: CodiceErroreDati } = {}): unknown {
  if (e instanceof ErroreDati) return e;
  const messaggio = e instanceof Error ? e.message : String(e);
  const trigger = RE_TRIGGER.exec(messaggio)?.[1] as CodiceErroreDati | undefined;
  if (trigger) return new ErroreDati(trigger, { causa: e });
  if (/UNIQUE constraint failed/i.test(messaggio)) return new ErroreDati(opzioni.duplicato ?? 'input_non_valido', { causa: e });
  if (/(CHECK|NOT NULL|FOREIGN KEY) constraint failed|cannot store .* value in .* column/i.test(messaggio)) {
    return new ErroreDati('input_non_valido', { causa: e });
  }
  return e;
}

/** Esegue un'operazione e rilancia l'errore tradotto. */
export async function conErroriTradotti<T>(operazione: () => Promise<T>, opzioni: { duplicato?: CodiceErroreDati } = {}): Promise<T> {
  try {
    return await operazione();
  } catch (e) {
    throw traduciErrore(e, opzioni);
  }
}
