/**
 * POST wallet-verifica { nonceId, firma, etichetta? } → { wallet }
 * Controlla il nonce (dell'utente, non usato, non scaduto), verifica la firma e salva il wallet come verificato.
 * Il limite dei wallet del piano lo applica il trigger del database (errore `limite_wallet`).
 */
import { verificaFirma, type FamigliaIndirizzo } from '@holotally/core';
import { utenteRichiesto, type VerificaToken } from '../_shared/auth.ts';
import type { ConfigCors } from '../_shared/cors.ts';
import { ErroreApi, gestisci } from '../_shared/http.ts';
import type { Log } from '../_shared/log.ts';
import { eUuid, leggiCorpoJson, testoFacoltativo, testoObbligatorio } from '../_shared/validazione.ts';

export interface NonceSalvato {
  id: string;
  utente: string;
  famiglia: FamigliaIndirizzo;
  indirizzo: string;
  messaggio: string;
  scade: string;
  usatoIl: string | null;
}

export interface WalletDaSalvare {
  utente: string;
  famiglia: FamigliaIndirizzo;
  indirizzo: string;
  etichetta: string | null;
}

export interface WalletSalvato {
  id: string;
  famiglia: FamigliaIndirizzo;
  indirizzo: string;
  etichetta: string | null;
  stato: 'verificato' | 'sola_lettura';
}

export interface RepoVerifica {
  leggiNonce(id: string): Promise<NonceSalvato | null>;
  /** Segna il nonce come usato solo se non lo era: falso se un'altra richiesta l'ha già usato. */
  segnaUsato(id: string, ora: string): Promise<boolean>;
  /** Inserisce il wallet come verificato o promuove quello in sola lettura. Lancia ErroreApi('limite_wallet'). */
  salvaVerificato(w: WalletDaSalvare): Promise<WalletSalvato>;
}

export interface DipendenzeWalletVerifica {
  cors: ConfigCors;
  log: Log;
  autentica: VerificaToken;
  repo: RepoVerifica;
  ora?: () => Date;
}

/** Firma Solana in base58 o EVM in esadecimale con 0x. */
const FORMATO_FIRMA = /^(0x[0-9a-fA-F]+|[1-9A-HJ-NP-Za-km-z]+)$/;

export function creaGestoreWalletVerifica(d: DipendenzeWalletVerifica) {
  const ora = d.ora ?? (() => new Date());
  return gestisci({ metodi: ['POST'], cors: d.cors, log: d.log }, async (req) => {
    const utente = await utenteRichiesto(req, d.autentica);
    const corpo = await leggiCorpoJson(req);
    const nonceId = corpo.nonceId;
    if (!eUuid(nonceId)) throw new ErroreApi('input_non_valido', 'Campo "nonceId" non valido.');
    const firma = testoObbligatorio(corpo, 'firma', { max: 200, formato: FORMATO_FIRMA });
    const etichetta = testoFacoltativo(corpo, 'etichetta', { max: 40 });

    const nonce = await d.repo.leggiNonce(nonceId);
    if (!nonce || nonce.utente !== utente.id) throw new ErroreApi('non_trovato', 'Richiesta di verifica non trovata.');
    const adesso = ora();
    if (nonce.usatoIl !== null || new Date(nonce.scade) <= adesso) {
      throw new ErroreApi('nonce_scaduto', 'La richiesta di firma è scaduta: ricomincia il collegamento.');
    }
    if (!verificaFirma(nonce.famiglia, nonce.messaggio, firma, nonce.indirizzo)) {
      d.log.avviso('firma_rifiutata', { famiglia: nonce.famiglia });
      throw new ErroreApi('firma_non_valida', 'La firma non corrisponde a questo wallet.');
    }
    if (!(await d.repo.segnaUsato(nonce.id, adesso.toISOString()))) {
      throw new ErroreApi('nonce_scaduto', 'La richiesta di firma è già stata usata.');
    }
    const wallet = await d.repo.salvaVerificato({ utente: utente.id, famiglia: nonce.famiglia, indirizzo: nonce.indirizzo, etichetta });
    d.log.info('wallet_verificato', { famiglia: nonce.famiglia });
    return { wallet };
  });
}
