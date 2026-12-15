/**
 * Righe restituite dal livello dati. Hanno i nomi delle colonne (snake_case) e i tipi JSON che
 * restituiva PostgREST (booleani veri, jsonb già letti), così i convertitori dell'app
 * (app/src/servizi/modelli.ts) restano validi quando l'API le inoltra al browser.
 * La colonna `utente` non compare: è sempre l'utente autenticato.
 */
import type {
  CanaleAvviso,
  DifferenzaPrezzi,
  VoceConfrontoRitiro,
  Chain,
  FamigliaIndirizzo,
  Lingua,
  PeriodoLimite,
  Piattaforma,
  RuoloIndirizzo,
  TipoMovimento,
} from '@holotally/core';

export interface RigaWallet {
  id: string;
  famiglia: FamigliaIndirizzo;
  indirizzo: string;
  etichetta: string | null;
  stato: 'verificato' | 'sola_lettura';
  creato: string;
}

export interface RigaMovimento {
  id: number;
  chain: Chain;
  tx: string;
  indice_evento: number;
  data: string;
  wallet: string;
  piattaforma: Piattaforma;
  tipo: TipoMovimento;
  importo_micro: number;
  token: string;
  stimato: boolean;
  carta_id: number | null;
  controparte: string | null;
  creato: string;
}

export interface RigaCarta {
  id: number;
  piattaforma: Piattaforma;
  chain: Chain;
  contratto: string;
  token_id: string;
  nome: string | null;
  grader: string | null;
  voto: string | null;
  certificato: string | null;
  valore_dichiarato_micro: number | null;
  ultima_vendita_micro: number | null;
  ultima_vendita_il: string | null;
  proprietario: string | null;
  metadati: Record<string, unknown>;
  aggiornato: string;
}

export interface RigaPassaggio {
  id: number;
  carta_id: number;
  chain: Chain;
  tx: string;
  indice_evento: number;
  data: string;
  da: string | null;
  a: string | null;
  tipo: TipoMovimento;
  piattaforma: Piattaforma | null;
  prezzo_micro: number | null;
}

export interface RigaCambio {
  giorno: string;
  eur_per_usd: number;
}

export interface RigaRegola {
  id: number;
  piattaforma: Piattaforma;
  pack_slug: string;
  nome: string;
  url_fonte: string;
  letto_il: string;
  prezzo_micro: number | null;
  distribuzione: unknown;
  quota_buyback: number | null;
  finestra_buyback: string | null;
  hash: string;
}

export interface RigaTariffa {
  id: number;
  piattaforma: Piattaforma;
  paese: string;
  spedizione_eur: number;
  commissioni_eur: number;
  sdoganamento_eur: number;
  dazio_quota: number;
  iva_quota: number;
  origine_ue: boolean;
  fonte: string;
  valido_dal: string;
  note: string | null;
}

export interface RigaLimite {
  id: string;
  periodo: PeriodoLimite;
  piattaforma: Piattaforma | null;
  importo_eur: number;
  canale: CanaleAvviso;
  attivo: boolean;
  ultimo_avviso: string | null;
  creato: string;
}

/** Senza gli id Stripe, che restano lato server (come in esporta_dati). */
export interface RigaAbbonamento {
  stato: string | null;
  intervallo: 'mese' | 'anno' | null;
  scadenza: string | null;
  prova_fino: string | null;
  prova_usata: boolean;
  aggiornato: string;
}

export interface RigaPreferenze {
  lingua: Lingua;
  consenso_email: boolean;
  consenso_push: boolean;
  aggiornato: string;
}

export interface RigaPackSeguito {
  piattaforma: Piattaforma;
  pack_slug: string;
  creato: string;
}

/** Carta seguita (Pro) con i dati attuali della carta, l'ultima vendita e la differenza di prezzo tra piattaforme. */
export interface RigaCartaSeguita {
  carta_id: number;
  creato: string;
  /** Soglia dell'avviso sulla differenza di prezzo, in punti percentuali; null = avviso spento. */
  soglia_differenza_pct: number | null;
  carta: {
    id: number;
    piattaforma: Piattaforma;
    chain: Chain;
    nome: string | null;
    grader: string | null;
    voto: string | null;
    certificato: string | null;
    /** Proprietario attuale (indirizzo pubblico on-chain, come in RigaCarta). */
    proprietario: string | null;
    valore_dichiarato_micro: number | null;
    aggiornato: string;
  };
  /** Ultima vendita on-chain nota; `tipo` null se viene da `carte.ultima_vendita_micro`. */
  ultima_vendita: { prezzo_micro: number; data: string; piattaforma: Piattaforma | null; tipo: TipoMovimento | null } | null;
  /** Calcolo di @holotally/core (campi camelCase); null senza almeno due piattaforme con un prezzo. */
  differenza: DifferenzaPrezzi | null;
}

/** Pack seguito con la versione attuale delle regole (null se non ancora letta). */
export interface RigaPackSeguitoDettaglio extends RigaPackSeguito {
  nome: string | null;
  /** Data della versione attuale delle regole. */
  ultima_modifica: string | null;
}

/** Carta salvata per il calcolatore del costo di ritiro. `nome` viene dalla carta indicizzata, se collegata. */
export interface RigaCartaRitiro {
  id: string;
  carta_id: number | null;
  etichetta: string | null;
  nome: string | null;
  valore_eur: number;
  creato: string;
  aggiornato: string;
}

/** Confronto del costo di ritiro tra piattaforme (calcolo di @holotally/core, campi camelCase). */
export interface ConfrontoRitiro {
  valoreEur: number;
  paese: string;
  voci: VoceConfrontoRitiro[];
}

export interface RigaIndirizzo {
  id: number;
  piattaforma: Piattaforma;
  chain: Chain;
  indirizzo: string;
  ruolo: RuoloIndirizzo;
  valido_da: string | null;
  valido_a: string | null;
  fonte: string;
  verificato: boolean;
  note: string | null;
}
