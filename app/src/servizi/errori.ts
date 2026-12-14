/**
 * Errori tipizzati dei servizi. Le Edge Functions rispondono con `{ errore: { codice } }`;
 * il database solleva eccezioni con il codice come messaggio (P0001). Tutto diventa un
 * `CodiceErrore`, che l'interfaccia traduce con la chiave `errori.<codice>`.
 */
export const CODICI_ERRORE = [
  'non_autenticato',
  'input_non_valido',
  'limite_wallet',
  'firma_non_valida',
  'nonce_scaduto',
  'troppe_richieste',
  'servizio_non_configurato',
  'pro_non_attivo',
  'non_trovato',
  'errore_interno',
  'numero_limiti',
  'limite_solo_pro',
  'prova_gia_usata',
  'wallet_duplicato',
  'wallet_assente',
  'firma_rifiutata',
  'cambi_mancanti',
  'push_non_supportate',
  'push_negate',
  'rete',
] as const;

export type CodiceErrore = (typeof CODICI_ERRORE)[number];

export class ErroreServizio extends Error {
  readonly codice: CodiceErrore;

  constructor(codice: CodiceErrore, messaggio?: string) {
    super(messaggio ?? codice);
    this.name = 'ErroreServizio';
    this.codice = codice;
  }
}

export function eCodiceErrore(valore: unknown): valore is CodiceErrore {
  return typeof valore === 'string' && (CODICI_ERRORE as readonly string[]).includes(valore);
}

interface ErroreDatabase {
  code?: unknown;
  message?: unknown;
}

/** Converte qualsiasi errore (servizio, database, rete) in un codice noto. */
export function codiceDa(errore: unknown): CodiceErrore {
  if (errore instanceof ErroreServizio) return errore.codice;
  if (errore instanceof TypeError && /fetch|network|load failed/i.test(errore.message)) return 'rete';
  if (errore && typeof errore === 'object') {
    const e = errore as ErroreDatabase & { errore?: { codice?: unknown } };
    if (e.errore && eCodiceErrore(e.errore.codice)) return e.errore.codice;
    const messaggio = typeof e.message === 'string' ? e.message.trim() : '';
    if (eCodiceErrore(messaggio)) return messaggio;
    if (e.code === '23505') return 'wallet_duplicato';
    if (e.code === '23514' || e.code === '22P02' || e.code === '22023') return 'input_non_valido';
    if (e.code === 'PGRST116') return 'non_trovato';
    if (e.code === '42501' || e.code === 'PGRST301') return 'non_autenticato';
  }
  return 'errore_interno';
}

/** Rilancia come `ErroreServizio` un errore restituito da supabase-js. */
export function controlla<T>(risposta: { data: T; error: unknown }): T {
  if (risposta.error) throw new ErroreServizio(codiceDa(risposta.error));
  return risposta.data;
}
