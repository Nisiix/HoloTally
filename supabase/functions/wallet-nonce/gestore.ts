/**
 * POST wallet-nonce { indirizzo } → { nonceId, messaggio, famiglia }
 * Prepara il messaggio da firmare per collegare un wallet verificato. Il nonce scade dopo 10 minuti.
 */
import { creaMessaggioFirma, famigliaIndirizzo, normalizzaIndirizzo, type FamigliaIndirizzo } from '@holotally/core';
import { utenteRichiesto, type VerificaToken } from '../_shared/auth.ts';
import type { ConfigCors } from '../_shared/cors.ts';
import { casualeEsadecimale } from '../_shared/cripto.ts';
import { ErroreApi, gestisci } from '../_shared/http.ts';
import { limitaUtente, type ContatoreRichieste } from '../_shared/limite-richieste.ts';
import type { Log } from '../_shared/log.ts';
import { leggiCorpoJson, testoObbligatorio } from '../_shared/validazione.ts';

export const DURATA_NONCE_MS = 10 * 60 * 1000;
export const MAX_NONCE_ORA = 20;

export interface NonceDaSalvare {
  utente: string;
  famiglia: FamigliaIndirizzo;
  indirizzo: string;
  messaggio: string;
  scade: string;
}

export interface RepoNonce {
  /** Inserisce in nonce_firma e restituisce l'id. */
  creaNonce(n: NonceDaSalvare): Promise<string>;
}

export interface DipendenzeWalletNonce {
  cors: ConfigCors;
  log: Log;
  autentica: VerificaToken;
  repo: RepoNonce;
  contatore: ContatoreRichieste;
  appUrl: string | undefined;
  ora?: () => Date;
  nonce?: () => string;
}

function dominio(appUrl: string | undefined): string {
  try {
    return new URL(appUrl ?? '').host;
  } catch {
    throw new ErroreApi('servizio_non_configurato');
  }
}

export function creaGestoreWalletNonce(d: DipendenzeWalletNonce) {
  const ora = d.ora ?? (() => new Date());
  const nonce = d.nonce ?? (() => casualeEsadecimale(16));
  return gestisci({ metodi: ['POST'], cors: d.cors, log: d.log }, async (req) => {
    const utente = await utenteRichiesto(req, d.autentica);
    const corpo = await leggiCorpoJson(req);
    const grezzo = testoObbligatorio(corpo, 'indirizzo', { max: 64 });
    const famiglia = famigliaIndirizzo(grezzo);
    if (!famiglia) throw new ErroreApi('input_non_valido', 'Indirizzo non valido.');
    const host = dominio(d.appUrl);
    await limitaUtente(d.contatore, 'wallet-nonce', utente.id, MAX_NONCE_ORA, 3600);

    const indirizzo = normalizzaIndirizzo(grezzo);
    const emesso = ora();
    const scade = new Date(emesso.getTime() + DURATA_NONCE_MS).toISOString();
    const messaggio = creaMessaggioFirma({ dominio: host, indirizzo, famiglia, nonce: nonce(), emesso: emesso.toISOString(), scade });
    const nonceId = await d.repo.creaNonce({ utente: utente.id, famiglia, indirizzo, messaggio, scade });
    d.log.info('nonce_creato', { famiglia });
    return { nonceId, messaggio, famiglia };
  });
}
