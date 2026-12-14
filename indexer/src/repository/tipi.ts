/**
 * Repository dell'indicizzatore: un'interfaccia per area, così ogni lavoro dipende solo da ciò
 * che usa. Due implementazioni: HTTP verso l'API interna del Worker su D1 (produzione) e in memoria (test).
 */
import type { Chain, IndirizzoPiattaforma, Movimento, Piano, Piattaforma, TipoMovimento } from '@holotally/core';

export interface StatoIndirizzo {
  chain: Chain;
  indirizzo: string;
  ultimoCursore: string | null;
  storicoCompleto: boolean;
  ultimaLettura: string | null;
  prossimaLettura: string;
  erroriConsecutivi: number;
  ultimoErrore: string | null;
}

export interface CambioGiorno {
  giorno: string; // AAAA-MM-GG
  eurPerUsd: number;
  fonte: string;
}

export interface ControlloTotale {
  giorno: string;
  piattaforma: Piattaforma;
  totaleIndiceMicro: number;
  totaleDefillamaUsd: number | null;
  scartoQuota: number | null;
  allarme: boolean;
}

export interface SorgenteRegole {
  url: string;
  piattaforma: Piattaforma;
  packSlug: string;
  ultimaLettura: string | null;
}

export interface NuovaRegola {
  piattaforma: Piattaforma;
  packSlug: string;
  nome: string;
  urlFonte: string;
  lettoIl: string;
  prezzoMicro: number | null;
  hash: string;
}

export interface CartaDaAggiornare {
  id: number;
  piattaforma: Piattaforma;
  chain: Chain;
  contratto: string;
  tokenId: string;
}

export interface DatiCarta {
  nome: string | null;
  grader: string | null;
  voto: string | null;
  certificato: string | null;
  valoreDichiaratoMicro: number | null;
  metadati: Record<string, unknown>;
}

export interface Passaggio {
  chain: Chain;
  tx: string;
  indiceEvento: number;
  data: string;
  da: string | null;
  a: string | null;
  tipo: TipoMovimento;
  piattaforma: Piattaforma;
  prezzoMicro: number | null;
}

export interface RepositoryRegistro {
  caricaRegistro(): Promise<IndirizzoPiattaforma[]>;
  /** Inserisce voci scoperte (minter, operatori, claw machine) ignorando quelle già presenti. */
  salvaIndirizzi(voci: readonly IndirizzoPiattaforma[]): Promise<void>;
}

export interface RepositoryMovimenti {
  /** Upsert idempotente su (chain, tx, indice_evento, wallet); crea carte e passaggi collegati. */
  salvaMovimenti(movimenti: readonly Movimento[]): Promise<void>;
  haAcquistiPack(wallet: string, piattaforma: Piattaforma): Promise<boolean>;
}

export interface RepositoryStato {
  /** Indirizzi da leggere ora sulle chain indicate, dai più in ritardo. */
  statiDaLeggere(ora: Date, limite: number, chain: readonly Chain[]): Promise<StatoIndirizzo[]>;
  aggiornaStato(stato: StatoIndirizzo): Promise<void>;
  /** Piano migliore tra gli utenti che seguono l'indirizzo; null se nessuno lo segue. */
  pianoMigliore(chain: Chain, indirizzo: string): Promise<Piano | null>;
}

export interface RepositoryImpostazioni {
  leggiImpostazione<T>(chiave: string): Promise<T | null>;
  scriviImpostazione(chiave: string, valore: unknown): Promise<void>;
}

export interface RepositoryCambi {
  ultimoGiornoCambio(): Promise<string | null>;
  salvaCambi(cambi: readonly CambioGiorno[]): Promise<void>;
}

export interface RepositoryControlli {
  /** Somma in micro-USDC degli acquisti di pack non stimati del giorno UTC. */
  totaleAcquistiGiorno(giorno: string, piattaforma: Piattaforma): Promise<number>;
  salvaControlli(controlli: readonly ControlloTotale[]): Promise<void>;
}

export interface RepositoryRegole {
  sorgentiAttive(): Promise<SorgenteRegole[]>;
  ultimoHash(piattaforma: Piattaforma, packSlug: string): Promise<string | null>;
  inserisciRegola(regola: NuovaRegola): Promise<void>;
  segnaLettura(url: string, ora: Date): Promise<void>;
}

export interface RepositoryCarte {
  /** Carte senza metadati o aggiornate prima di `primaDi`. */
  carteDaAggiornare(limite: number, primaDi: Date): Promise<CartaDaAggiornare[]>;
  aggiornaCarta(id: number, dati: DatiCarta, ora: Date): Promise<void>;
}

export type RepositoryIndicizzatore = RepositoryRegistro &
  RepositoryMovimenti &
  RepositoryStato &
  RepositoryImpostazioni &
  RepositoryCambi &
  RepositoryControlli &
  RepositoryRegole &
  RepositoryCarte;
