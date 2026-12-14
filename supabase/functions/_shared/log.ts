/**
 * Log strutturati in JSON, una riga per evento.
 * I campi che possono contenere dati personali o segreti (indirizzi, email, importi, IP, token…)
 * vengono scartati qui, così un errore di chi scrive il log non finisce nei registri.
 */

export type ValoreLog = string | number | boolean | null | undefined;
export type CampiLog = Readonly<Record<string, ValoreLog>>;

export interface Log {
  info(evento: string, campi?: CampiLog): void;
  avviso(evento: string, campi?: CampiLog): void;
  errore(evento: string, campi?: CampiLog): void;
}

const CAMPI_VIETATI = /indirizz|email|mail|import|wallet|firma|token|^ip$|ip_|endpoint|segret|chiave|password|messaggio|nome|telefono/i;
const LUNGHEZZA_MASSIMA = 200;

function pulisci(campi: CampiLog): Record<string, ValoreLog> {
  const puliti: Record<string, ValoreLog> = {};
  for (const [chiave, valore] of Object.entries(campi)) {
    if (CAMPI_VIETATI.test(chiave) || valore === undefined) continue;
    puliti[chiave] = typeof valore === 'string' && valore.length > LUNGHEZZA_MASSIMA ? valore.slice(0, LUNGHEZZA_MASSIMA) : valore;
  }
  return puliti;
}

export function creaLog(funzione: string, scrivi: (riga: string) => void = (riga) => console.log(riga)): Log {
  const registra = (livello: string, evento: string, campi: CampiLog = {}) =>
    scrivi(JSON.stringify({ ...pulisci(campi), ora: new Date().toISOString(), livello, funzione, evento }));
  return {
    info: (evento, campi) => registra('info', evento, campi),
    avviso: (evento, campi) => registra('avviso', evento, campi),
    errore: (evento, campi) => registra('errore', evento, campi),
  };
}

/** Log che non scrive nulla, per i test. */
export const LOG_MUTO: Log = { info: () => {}, avviso: () => {}, errore: () => {} };
