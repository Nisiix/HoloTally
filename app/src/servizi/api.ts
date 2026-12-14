/**
 * Contratti delle funzioni del Worker (`/api/funzioni/<nome>`) usati dall'app. Le risposte
 * passano dagli adattatori di `modelli.ts`, che accettano nomi dei campi in snake_case o camelCase.
 */
import type { FamigliaIndirizzo, Movimento } from '@holotally/core';
import { invoca } from './funzioni.ts';
import { aCarta, aMovimenti, aWallet, type Carta, type Riga, type WalletUtente } from './modelli.ts';

export interface RispostaAnteprima {
  famiglia: FamigliaIndirizzo | null;
  movimenti: Movimento[];
  /** Somma dei valori dichiarati delle carte tenute, in micro-USDC. */
  valoreCarteMicro: number;
  numeroCarte: number;
  /** true se la lettura si è fermata prima di tutto lo storico (sul Worker sempre). */
  parziale: boolean;
  /** Firme lette al massimo per ogni conto Solana; null se la risposta non lo dice. */
  limiteTransazioni: number | null;
  /** Transazioni distinte con movimenti trovate; null se la risposta non lo dice. */
  transazioni: number | null;
}

function interoONull(v: unknown): number | null {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null;
}

export async function anteprima(indirizzo: string): Promise<RispostaAnteprima> {
  const r = await invoca<Riga>('anteprima', { indirizzo });
  const carte = Array.isArray(r.carte) ? (r.carte as Riga[]).map(aCarta) : [];
  const valoreDaCarte = carte.reduce((s, c) => s + (c.valoreDichiaratoMicro ?? 0), 0);
  const valoreDiretto = Number(r.valore_carte_micro ?? r.valoreCarteMicro);
  return {
    famiglia: r.famiglia === 'evm' || r.famiglia === 'solana' ? r.famiglia : null,
    movimenti: aMovimenti(Array.isArray(r.movimenti) ? (r.movimenti as Riga[]) : []),
    valoreCarteMicro: Number.isFinite(valoreDiretto) ? valoreDiretto : valoreDaCarte,
    numeroCarte: carte.length || Number(r.numero_carte ?? r.numeroCarte ?? 0) || 0,
    parziale: r.parziale === true,
    limiteTransazioni: interoONull(r.limiteTransazioni),
    transazioni: interoONull(r.transazioni),
  };
}

/** Dati del certificato letti dalla PSA Public API (null se PSA non lo conosce o non è raggiungibile). */
export interface DatiCertificato {
  soggetto: string | null;
  anno: string | null;
  marca: string | null;
  voto: string | null;
  popolazione: number | null;
}

export interface RispostaCertificato {
  certificato: DatiCertificato | null;
  carte: Carta[];
}

function testoONull(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v : null;
}

/** Per ora la funzione `certificato` accetta solo certificati PSA. */
export async function cercaCertificato(numero: string): Promise<RispostaCertificato> {
  const r = await invoca<Riga>('certificato', { grader: 'PSA', numero });
  const c = r.certificato && typeof r.certificato === 'object' ? (r.certificato as Riga) : null;
  return {
    certificato: c
      ? {
          soggetto: testoONull(c.soggetto),
          anno: testoONull(c.anno),
          marca: testoONull(c.marca),
          voto: testoONull(c.voto),
          popolazione: typeof c.popolazione === 'number' ? c.popolazione : null,
        }
      : null,
    carte: Array.isArray(r.carte) ? (r.carte as Riga[]).map(aCarta) : [],
  };
}

export interface Nonce {
  /** `nonceId` restituito da wallet-nonce. */
  id: string | null;
  messaggio: string;
}

export async function chiediNonce(famiglia: FamigliaIndirizzo, indirizzo: string): Promise<Nonce> {
  const r = await invoca<Riga>('wallet-nonce', { famiglia, indirizzo });
  const id = r.nonceId ?? r.id;
  return { id: id === undefined || id === null ? null : String(id), messaggio: String(r.messaggio ?? '') };
}

/** Il backend legge famiglia e indirizzo dal nonce salvato: il client invia solo nonce e firma. */
export async function verificaFirma(nonce: Nonce, firma: string, etichetta: string | null): Promise<WalletUtente | null> {
  const r = await invoca<Riga>('wallet-verifica', { nonceId: nonce.id, firma, etichetta });
  return r.wallet && typeof r.wallet === 'object' ? aWallet(r.wallet as Riga) : null;
}

export async function inviaPushDiProva(): Promise<void> {
  await invoca('push-prova');
}

export async function apriCheckout(intervallo: 'mese' | 'anno'): Promise<string> {
  const r = await invoca<Riga>('stripe-checkout', { intervallo });
  return String(r.url ?? '');
}

export async function apriPortale(): Promise<string> {
  const r = await invoca<Riga>('stripe-portale');
  return String(r.url ?? '');
}

export async function eliminaAccount(): Promise<void> {
  await invoca('account-elimina', { conferma: true });
}
