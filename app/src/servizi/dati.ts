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
  aCartaRitiro,
  aCartaSeguita,
  aConfrontoRitiro,
  aPackSeguito,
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
  type CartaRitiro,
  type CartaSeguita,
  type ConfrontoRitiro,
  type PackSeguito,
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

/** Piano dell'utente e, per gli account di test del manutentore, lo stato del "Pro di prova". */
export interface StatoPiano {
  piano: Piano;
  accountTest: boolean;
  proForzato: boolean;
}

export async function leggiPiano(): Promise<StatoPiano> {
  const r = await leggi<{ piano?: unknown; accountTest?: unknown; proForzato?: unknown } | null>('/piano');
  return { piano: r?.piano === 'pro' ? 'pro' : 'free', accountTest: r?.accountTest === true, proForzato: r?.proForzato === true };
}

/** Accende o spegne il Pro di prova dell'account di test (404 `non_trovato` per gli altri account). */
export async function impostaProForzato(valore: boolean): Promise<boolean> {
  const r = await chiamaApi<{ proForzato?: unknown } | null>('PUT', '/dati/account-test', { corpo: { proForzato: valore } });
  return r?.proForzato === true;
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

// ── Carte seguite (Pro: aggiungere e cambiare la soglia; ogni piano: vedere e togliere) ──

export async function elencaCarteSeguite(): Promise<CartaSeguita[]> {
  return righe(await leggi<unknown>('/carte-seguite')).map(aCartaSeguita);
}

/** Senza soglia vale quella predefinita dell'API (20%). */
export async function seguiCarta(cartaId: number, sogliaDifferenzaPct?: number | null): Promise<CartaSeguita | null> {
  const corpo = sogliaDifferenzaPct === undefined ? { cartaId } : { cartaId, sogliaDifferenzaPct };
  const r = await chiamaApi<Riga | null>('POST', '/dati/carte-seguite', { corpo });
  return r ? aCartaSeguita(r) : null;
}

/** Soglia in punti percentuali (5-200); null spegne l'avviso sulla differenza di prezzo. */
export async function impostaSogliaCarta(cartaId: number, sogliaDifferenzaPct: number | null): Promise<void> {
  await chiamaApi('PUT', `/dati/carte-seguite/${encodeURIComponent(String(cartaId))}`, { corpo: { sogliaDifferenzaPct } });
}

export async function smettiDiSeguireCarta(cartaId: number): Promise<void> {
  await chiamaApi('DELETE', `/dati/carte-seguite/${encodeURIComponent(String(cartaId))}`);
}

// ── Pack seguiti ──

export async function elencaPackSeguiti(): Promise<PackSeguito[]> {
  return righe(await leggi<unknown>('/pack-seguiti')).map(aPackSeguito);
}

/** Un pack che l'archivio non conosce risponde `non_trovato`. */
export async function seguiPack(piattaforma: Piattaforma, packSlug: string): Promise<PackSeguito | null> {
  const r = await chiamaApi<Riga | null>('POST', '/dati/pack-seguiti', { corpo: { piattaforma, packSlug } });
  return r ? aPackSeguito(r) : null;
}

export async function smettiDiSeguirePack(piattaforma: Piattaforma, packSlug: string): Promise<void> {
  await chiamaApi('DELETE', `/dati/pack-seguiti/${encodeURIComponent(piattaforma)}/${encodeURIComponent(packSlug)}`);
}

// ── Costo di ritiro: confronto tra piattaforme e carte salvate ──

/** L'API accetta il valore con al massimo due decimali (es. `150.5`). */
function valoreQuery(valoreEur: number): string {
  return String(Math.round(valoreEur * 100) / 100);
}

export async function confrontaRitiro(valoreEur: number, paese = 'IT'): Promise<ConfrontoRitiro> {
  return aConfrontoRitiro(await leggi<Riga | null>('/ritiro/confronto', { valoreEur: valoreQuery(valoreEur), paese }));
}

export async function elencaCarteRitiro(): Promise<CartaRitiro[]> {
  return righe(await leggi<unknown>('/carte-ritiro')).map(aCartaRitiro);
}

export interface DatiCartaRitiro {
  cartaId: number | null;
  etichetta: string | null;
  valoreEur: number;
}

function corpoCartaRitiro(d: DatiCartaRitiro): DatiCartaRitiro {
  return { cartaId: d.cartaId, etichetta: d.etichetta, valoreEur: d.valoreEur };
}

export async function salvaCartaRitiro(d: DatiCartaRitiro): Promise<CartaRitiro> {
  return aCartaRitiro(await chiamaApi<Riga>('POST', '/dati/carte-ritiro', { corpo: corpoCartaRitiro(d) }));
}

export async function aggiornaCartaRitiro(id: string, d: DatiCartaRitiro): Promise<void> {
  await chiamaApi('PUT', `/dati/carte-ritiro/${encodeURIComponent(id)}`, { corpo: corpoCartaRitiro(d) });
}

export async function eliminaCartaRitiro(id: string): Promise<void> {
  await chiamaApi('DELETE', `/dati/carte-ritiro/${encodeURIComponent(id)}`);
}

export async function confrontoCartaRitiro(id: string, paese = 'IT'): Promise<ConfrontoRitiro> {
  return aConfrontoRitiro(await leggi<Riga | null>(`/carte-ritiro/${encodeURIComponent(id)}/confronto`, { paese }));
}
