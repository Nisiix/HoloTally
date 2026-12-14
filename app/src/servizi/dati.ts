/**
 * Accesso ai dati (pattern Repository): le pagine non conoscono l'API né le tabelle.
 * Ogni funzione chiama una rotta di `/api/dati` del Worker; le righe arrivano con i nomi delle
 * colonne in snake_case e passano dagli adattatori di `modelli.ts`. Le rotte dell'utente
 * leggono la sessione dal cookie e restituiscono solo i suoi dati.
 */
import type { CanaleAvviso, FamigliaIndirizzo, Limite, Movimento, PeriodoLimite, Piano, Piattaforma } from '@holotally/core';
import { ErroreServizio } from './errori.ts';
import { chiamaApi } from './http.ts';
import {
  aAbbonamento,
  aCarta,
  aLimite,
  aMovimenti,
  aPassaggio,
  aPreferenze,
  aRegola,
  aTabellaCambi,
  aTariffa,
  aWallet,
  type Abbonamento,
  type Carta,
  type PassaggioCarta,
  type Preferenze,
  type RegolaPack,
  type Riga,
  type TariffaRitiroRiga,
  type WalletUtente,
} from './modelli.ts';

/** Righe per pagina di `GET /regole` (massimo accettato dall'API). */
export const PAGINA_REGOLE = 1000;

const leggi = <T>(percorso: string, query?: Record<string, string | number | null | undefined>) =>
  chiamaApi<T>('GET', `/dati${percorso}`, { query });

function righe(valore: unknown): Riga[] {
  return Array.isArray(valore) ? (valore as Riga[]) : [];
}

// ── Impostazioni e piano ──

export async function leggiProAttivo(): Promise<boolean> {
  const r = await leggi<{ proAttivo?: unknown } | null>('/pro-attivo');
  return r?.proAttivo === true;
}

export async function leggiPiano(): Promise<Piano> {
  const r = await leggi<{ piano?: unknown } | null>('/piano');
  return r?.piano === 'pro' ? 'pro' : 'free';
}

export async function leggiAbbonamento(): Promise<Abbonamento | null> {
  return aAbbonamento(await leggi<Riga | null>('/abbonamento'));
}

/** Avvia la prova Pro e restituisce la data di fine. */
export async function avviaProva(): Promise<string> {
  const r = await chiamaApi<{ provaFino?: unknown } | null>('POST', '/dati/prova');
  return String(r?.provaFino ?? '');
}

/** Tutti i dati dell'utente (GDPR art. 20). */
export async function esportaDati(): Promise<unknown> {
  return leggi<unknown>('/esportazione');
}

// ── Cambi ──

/** Cambi dal giorno indicato (o tutti); l'API aggiunge l'ultimo giorno precedente per coprire l'inizio. */
export async function leggiCambi(dal?: string): Promise<Map<string, number>> {
  const tabella = aTabellaCambi(righe(await leggi<unknown>('/cambi', { dal: dal?.slice(0, 10) })));
  if (tabella.size === 0) throw new ErroreServizio('cambi_mancanti');
  return tabella;
}

// ── Wallet ──

export async function elencaWallet(): Promise<WalletUtente[]> {
  return righe(await leggi<unknown>('/wallet')).map(aWallet);
}

export async function aggiungiWalletSolaLettura(
  famiglia: FamigliaIndirizzo,
  indirizzo: string,
  etichetta: string | null,
): Promise<WalletUtente> {
  return aWallet(await chiamaApi<Riga>('POST', '/dati/wallet', { corpo: { famiglia, indirizzo, etichetta } }));
}

export async function rinominaWallet(id: string, etichetta: string | null): Promise<void> {
  await chiamaApi('PATCH', `/dati/wallet/${encodeURIComponent(id)}`, { corpo: { etichetta } });
}

export async function rimuoviWallet(id: string): Promise<void> {
  await chiamaApi('DELETE', `/dati/wallet/${encodeURIComponent(id)}`);
}

// ── Movimenti ──

/** Movimenti dei wallet dell'utente (l'API limita già ai propri e, nel Free, agli ultimi 12 mesi). */
export async function leggiMovimenti(dal?: string, al?: string): Promise<Movimento[]> {
  return aMovimenti(righe(await leggi<unknown>('/movimenti', { dal, al })));
}

// ── Carte ──

/** Carte tenute dai wallet collegati dall'utente. */
export async function carteDellUtente(): Promise<Carta[]> {
  return righe(await leggi<unknown>('/carte')).map(aCarta);
}

export async function leggiCarta(id: number): Promise<Carta | null> {
  const r = await leggi<Riga | null>(`/carte/${encodeURIComponent(String(id))}`);
  return r ? aCarta(r) : null;
}

export async function passaggiCarta(id: number): Promise<PassaggioCarta[]> {
  return righe(await leggi<unknown>(`/carte/${encodeURIComponent(String(id))}/passaggi`)).map(aPassaggio);
}

export async function carteConCertificato(certificato: string): Promise<Carta[]> {
  return righe(await leggi<unknown>(`/certificati/${encodeURIComponent(certificato)}/carte`)).map(aCarta);
}

// ── Regole dei pack ──

/** Tutte le versioni delle regole, dalla più recente, a pagine di `PAGINA_REGOLE`. */
export async function leggiRegole(): Promise<RegolaPack[]> {
  const tutte: Riga[] = [];
  for (let offset = 0; ; offset += PAGINA_REGOLE) {
    const blocco = righe(await leggi<unknown>('/regole', { limite: PAGINA_REGOLE, offset }));
    tutte.push(...blocco);
    if (blocco.length < PAGINA_REGOLE) return tutte.map(aRegola);
  }
}

export async function regolaAttuale(piattaforma: Piattaforma, packSlug: string): Promise<RegolaPack | null> {
  const r = await leggi<Riga | null>(`/regole/${encodeURIComponent(piattaforma)}/${encodeURIComponent(packSlug)}`);
  return r ? aRegola(r) : null;
}

// ── Tariffe di ritiro ──

/** Una tariffa per piattaforma (la più recente), per l'Italia. */
export async function leggiTariffe(): Promise<TariffaRitiroRiga[]> {
  return righe(await leggi<unknown>('/tariffe-ritiro', { paese: 'IT' })).map(aTariffa);
}

// ── Limiti ──

export async function elencaLimiti(): Promise<Limite[]> {
  return righe(await leggi<unknown>('/limiti')).map(aLimite);
}

export interface DatiLimite {
  periodo: PeriodoLimite;
  piattaforma: Piattaforma | null;
  importoEur: number;
  canale: CanaleAvviso;
  attivo: boolean;
}

function corpoLimite(d: DatiLimite): DatiLimite {
  return { periodo: d.periodo, piattaforma: d.piattaforma, importoEur: d.importoEur, canale: d.canale, attivo: d.attivo };
}

export async function creaLimite(d: DatiLimite): Promise<void> {
  await chiamaApi('POST', '/dati/limiti', { corpo: corpoLimite(d) });
}

export async function aggiornaLimite(id: string, d: DatiLimite): Promise<void> {
  await chiamaApi('PUT', `/dati/limiti/${encodeURIComponent(id)}`, { corpo: corpoLimite(d) });
}

export async function eliminaLimite(id: string): Promise<void> {
  await chiamaApi('DELETE', `/dati/limiti/${encodeURIComponent(id)}`);
}

// ── Preferenze e notifiche push ──

export async function leggiPreferenze(): Promise<Preferenze> {
  return aPreferenze(await leggi<Riga | null>('/preferenze'));
}

export async function salvaPreferenze(p: Preferenze): Promise<void> {
  await chiamaApi('PUT', '/dati/preferenze', {
    corpo: { lingua: p.lingua, consensoEmail: p.consensoEmail, consensoPush: p.consensoPush },
  });
}

export interface DatiIscrizionePush {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export async function salvaIscrizionePush(d: DatiIscrizionePush): Promise<void> {
  await chiamaApi('PUT', '/dati/iscrizioni-push', { corpo: { endpoint: d.endpoint, p256dh: d.p256dh, auth: d.auth } });
}

/** L'endpoint va nel corpo, mai nell'URL (che finisce nei log). */
export async function rimuoviIscrizionePush(endpoint: string): Promise<void> {
  await chiamaApi('DELETE', '/dati/iscrizioni-push', { corpo: { endpoint } });
}
