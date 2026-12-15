/**
 * Errori tipizzati dei servizi. L'API del Worker risponde con `{ errore: { codice } }` (o
 * `{ errore, messaggio }` per 429 e 503) e uno stato HTTP; Better Auth con `{ code, message }`.
 * Tutto diventa un `CodiceErrore`, che l'interfaccia traduce con la chiave `errori.<codice>`.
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
  'numero_massimo',
  'codice_non_valido',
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
  /** Per `numero_massimo` (e `limite_wallet`): numero massimo del piano, se l'API lo indica. */
  readonly massimo: number | null;

  constructor(codice: CodiceErrore, messaggio?: string, dettagli: { massimo?: number | null } = {}) {
    super(messaggio ?? codice);
    this.name = 'ErroreServizio';
    this.codice = codice;
    this.massimo = dettagli.massimo ?? null;
  }
}

export function eCodiceErrore(valore: unknown): valore is CodiceErrore {
  return typeof valore === 'string' && (CODICI_ERRORE as readonly string[]).includes(valore);
}

/** Codici di Better Auth (plugin email OTP) per un codice d'accesso sbagliato, scaduto o esaurito. */
const CODICI_OTP = new Set(['INVALID_OTP', 'OTP_EXPIRED', 'TOO_MANY_ATTEMPTS']);
const CODICI_INPUT = new Set(['INVALID_EMAIL', 'VALIDATION_ERROR', 'BODY_MUST_BE_AN_OBJECT']);

/** Codice esplicito nel corpo: `{ errore: { codice } }`, `{ errore: 'codice' }` o `{ code }` di Better Auth. */
function codiceDalCorpo(corpo: unknown): CodiceErrore | null {
  if (!corpo || typeof corpo !== 'object') return null;
  const c = corpo as { errore?: unknown; code?: unknown };
  const errore = c.errore && typeof c.errore === 'object' ? (c.errore as { codice?: unknown }).codice : c.errore;
  if (eCodiceErrore(errore)) return errore;
  if (typeof c.code === 'string') {
    if (CODICI_OTP.has(c.code)) return 'codice_non_valido';
    if (CODICI_INPUT.has(c.code)) return 'input_non_valido';
  }
  return null;
}

/** Numero massimo del piano nel corpo `{ errore: { codice, massimo } }`; null se assente o non valido. */
export function massimoDalCorpo(corpo: unknown): number | null {
  if (!corpo || typeof corpo !== 'object') return null;
  const errore = (corpo as { errore?: unknown }).errore;
  const massimo = errore && typeof errore === 'object' ? (errore as { massimo?: unknown }).massimo : undefined;
  return typeof massimo === 'number' && Number.isSafeInteger(massimo) && massimo >= 0 ? massimo : null;
}

/** Codice di una risposta HTTP non riuscita: dal corpo se c'è, altrimenti dallo stato. */
export function codiceDaRisposta(stato: number, corpo: unknown): CodiceErrore {
  const daCorpo = codiceDalCorpo(corpo);
  if (daCorpo) return daCorpo;
  if (stato === 401) return 'non_autenticato';
  if (stato === 404) return 'non_trovato';
  if (stato === 429) return 'troppe_richieste';
  if (stato === 503) return 'servizio_non_configurato';
  if (stato === 400 || stato === 422) return 'input_non_valido';
  return 'errore_interno';
}

/** Converte qualsiasi errore (servizio, API, Better Auth, rete) in un codice noto. */
export function codiceDa(errore: unknown): CodiceErrore {
  if (errore instanceof ErroreServizio) return errore.codice;
  if (errore instanceof TypeError && /fetch|network|load failed/i.test(errore.message)) return 'rete';
  if (errore && typeof errore === 'object') {
    // Errore del client di Better Auth: corpo della risposta più `status`.
    const stato = (errore as { status?: unknown }).status;
    if (typeof stato === 'number') return stato === 0 ? 'rete' : codiceDaRisposta(stato, errore);
    const daCorpo = codiceDalCorpo(errore);
    if (daCorpo) return daCorpo;
  }
  return 'errore_interno';
}

/**
 * Chiave di traduzione e parametri del messaggio per l'utente. `numero_massimo` dice il massimo del
 * piano quando l'API lo indica; senza numero usa un testo che non lo nomina.
 */
export function messaggioErrore(errore: unknown): { chiave: string; parametri: Record<string, number> } {
  const codice = codiceDa(errore);
  if (codice !== 'numero_massimo') return { chiave: `errori.${codice}`, parametri: {} };
  const massimo = errore instanceof ErroreServizio ? errore.massimo : massimoDalCorpo(errore);
  return massimo === null
    ? { chiave: 'errori.numero_massimoSenzaNumero', parametri: {} }
    : { chiave: 'errori.numero_massimo', parametri: { massimo } };
}
