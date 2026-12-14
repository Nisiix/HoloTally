/**
 * Log strutturati: una riga JSON per evento con livello, lavoro, evento, ora e conteggi.
 * Mai indirizzi, email, URL (possono contenere chiavi), firme, hash di transazione o importi:
 * i testi passano da `ripulisciTesto` e i campi con nomi da importo vengono scartati.
 */

export type Livello = 'debug' | 'info' | 'warn' | 'error';
export type CampiLog = Record<string, string | number | boolean | null | undefined>;

export interface Log {
  debug(evento: string, campi?: CampiLog): void;
  info(evento: string, campi?: CampiLog): void;
  warn(evento: string, campi?: CampiLog): void;
  errore(evento: string, errore: unknown, campi?: CampiLog): void;
}

export interface OpzioniLog {
  scrivi?: (riga: string) => void;
  ora?: () => Date;
}

const SOSTITUZIONI: Array<[RegExp, string]> = [
  [/https?:\/\/[^\s"'<>]+/gi, '[url]'],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]'],
  [/0x[0-9a-fA-F]{64}\b/g, '[hash]'],
  [/0x[0-9a-fA-F]{40}\b/g, '[indirizzo]'],
  // Firme Solana (87-88 caratteri) e indirizzi base58 (32-44).
  [/\b[1-9A-HJ-NP-Za-km-z]{80,90}\b/g, '[firma]'],
  [/\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g, '[indirizzo]'],
];

const CAMPI_VIETATI = /importo|amount|micro|usd|eur|prezzo|valore|email|indirizzo|wallet_id|address/i;

export function ripulisciTesto(testo: string): string {
  return SOSTITUZIONI.reduce((t, [re, sost]) => t.replace(re, sost), testo).slice(0, 500);
}

function ripulisciCampi(campi: CampiLog | undefined): CampiLog {
  const puliti: CampiLog = {};
  for (const [chiave, valore] of Object.entries(campi ?? {})) {
    if (CAMPI_VIETATI.test(chiave) || valore === undefined) continue;
    puliti[chiave] = typeof valore === 'string' ? ripulisciTesto(valore) : valore;
  }
  return puliti;
}

export function messaggioErrore(errore: unknown): string {
  return ripulisciTesto(errore instanceof Error ? errore.message : String(errore));
}

export function creaLog(lavoro: string, o: OpzioniLog = {}): Log {
  const scrivi = o.scrivi ?? ((riga: string) => console.log(riga));
  const ora = o.ora ?? (() => new Date());
  const emetti = (livello: Livello, evento: string, campi?: CampiLog) => {
    scrivi(JSON.stringify({ livello, lavoro, evento: ripulisciTesto(evento), ora: ora().toISOString(), ...ripulisciCampi(campi) }));
  };
  return {
    debug: (e, c) => emetti('debug', e, c),
    info: (e, c) => emetti('info', e, c),
    warn: (e, c) => emetti('warn', e, c),
    errore: (e, err, c) =>
      emetti('error', e, {
        ...c,
        errore: err instanceof Error ? err.name : 'Errore',
        messaggio: messaggioErrore(err),
      }),
  };
}
