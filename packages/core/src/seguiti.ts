/**
 * Carte e pack seguiti (Pro): prezzo di riferimento di una carta, differenza di prezzo tra piattaforme
 * della stessa carta graduata (F6), cambi tra due versioni delle regole di un pack (F3) e tipo di
 * evento di un passaggio di mano (F2). Calcoli neutri: descrivono un fatto, non suggeriscono acquisti.
 */
import { PIATTAFORME, type Piattaforma, type TipoMovimento } from './tipi.ts';

/** Soglia della differenza di prezzo in punti percentuali, scelta dall'utente per ogni carta seguita. */
export const SOGLIA_DIFFERENZA_PCT = { predefinita: 20, minima: 5, massima: 200 } as const;

/** Un'ultima vendita on-chain più vecchia di così non rappresenta più il prezzo attuale. */
export const GIORNI_VALIDITA_VENDITA = 90;

export type FontePrezzo = 'vendita' | 'valore_dichiarato';

/** Dati di prezzo di una carta su una piattaforma, come stanno in `carte` e `passaggi_carta`. */
export interface DatiPrezzoCarta {
  /** Ultima vendita on-chain nota (passaggio con prezzo o `carte.ultima_vendita_micro`). */
  venditaMicro: number | null;
  venditaIl: string | null;
  /** Valore dichiarato dalla piattaforma. */
  valoreDichiaratoMicro: number | null;
  /** Ultimo aggiornamento della carta (data del valore dichiarato). */
  aggiornato: string;
}

export interface PrezzoRiferimento {
  micro: number;
  fonte: FontePrezzo;
  il: string;
}

/**
 * Prezzo con cui la carta compare nel confronto: l'ultima vendita on-chain se non più vecchia di
 * GIORNI_VALIDITA_VENDITA, altrimenti il valore dichiarato dalla piattaforma. Null se mancano entrambi.
 * Nessun annuncio in vendita è indicizzato: il confronto usa solo vendite e valori dichiarati.
 */
export function prezzoDiRiferimento(d: DatiPrezzoCarta, ora: Date): PrezzoRiferimento | null {
  if (d.venditaMicro !== null && d.venditaIl !== null) {
    const eta = ora.getTime() - new Date(d.venditaIl).getTime();
    if (eta <= GIORNI_VALIDITA_VENDITA * 86_400_000) return { micro: d.venditaMicro, fonte: 'vendita', il: d.venditaIl };
  }
  if (d.valoreDichiaratoMicro !== null) return { micro: d.valoreDichiaratoMicro, fonte: 'valore_dichiarato', il: d.aggiornato };
  return null;
}

export interface PrezzoPiattaforma extends PrezzoRiferimento {
  piattaforma: Piattaforma;
  /** Riga di `carte` da cui viene il prezzo. */
  cartaId: number;
}

export interface DifferenzaPrezzi {
  /** Un prezzo per piattaforma (il più recente), nell'ordine di PIATTAFORME. */
  prezzi: PrezzoPiattaforma[];
  minimoMicro: number;
  massimoMicro: number;
  differenzaMicro: number;
  /** (massimo − minimo) / minimo × 100, arrotondata al decimo. */
  differenzaPct: number;
}

/**
 * Differenza di prezzo della stessa carta graduata tra piattaforme. Null con meno di due piattaforme
 * con un prezzo o con un prezzo minimo pari a zero (percentuale non definita).
 */
export function differenzaPrezzi(prezzi: readonly PrezzoPiattaforma[]): DifferenzaPrezzi | null {
  const perPiattaforma = new Map<Piattaforma, PrezzoPiattaforma>();
  for (const p of prezzi) {
    const attuale = perPiattaforma.get(p.piattaforma);
    if (!attuale || p.il > attuale.il) perPiattaforma.set(p.piattaforma, p);
  }
  if (perPiattaforma.size < 2) return null;
  const scelti = PIATTAFORME.flatMap((p) => perPiattaforma.get(p) ?? []);
  const valori = scelti.map((p) => p.micro);
  const minimo = Math.min(...valori);
  const massimo = Math.max(...valori);
  if (minimo <= 0) return null;
  const differenza = massimo - minimo;
  return {
    prezzi: scelti,
    minimoMicro: minimo,
    massimoMicro: massimo,
    differenzaMicro: differenza,
    differenzaPct: Math.round((differenza / minimo) * 1000) / 10,
  };
}

/** Vero se la differenza raggiunge la soglia (in punti percentuali). */
export function superaSoglia(d: DifferenzaPrezzi | null, sogliaPct: number): boolean {
  return d !== null && d.differenzaPct >= sogliaPct;
}

// ───────── Regole dei pack ─────────

/** I campi di una versione delle regole che contano per l'avviso dei pack seguiti. */
export interface VersioneRegole {
  prezzoMicro: number | null;
  quotaBuyback: number | null;
  finestraBuyback: string | null;
  distribuzione: unknown;
}

export type CambioRegola =
  | { campo: 'prezzo'; prima: number | null; dopo: number | null }
  | { campo: 'quota_buyback'; prima: number | null; dopo: number | null }
  | { campo: 'finestra_buyback'; prima: string | null; dopo: string | null }
  | { campo: 'distribuzione'; prima: unknown; dopo: unknown };

/** JSON con le chiavi degli oggetti in ordine: due distribuzioni uguali danno lo stesso testo. */
function jsonCanonico(valore: unknown): string {
  if (Array.isArray(valore)) return `[${valore.map(jsonCanonico).join(',')}]`;
  if (valore !== null && typeof valore === 'object') {
    const voci = Object.entries(valore as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${voci.map(([k, v]) => `${JSON.stringify(k)}:${jsonCanonico(v)}`).join(',')}}`;
  }
  return JSON.stringify(valore ?? null);
}

/**
 * Cambi di prezzo, percentuale e finestra di buyback e distribuzione dei valori tra due versioni.
 * Elenco vuoto se la pagina è cambiata solo in altre parti (nessun avviso).
 */
export function cambiRegole(prima: VersioneRegole, dopo: VersioneRegole): CambioRegola[] {
  const cambi: CambioRegola[] = [];
  if (prima.prezzoMicro !== dopo.prezzoMicro) cambi.push({ campo: 'prezzo', prima: prima.prezzoMicro, dopo: dopo.prezzoMicro });
  if (prima.quotaBuyback !== dopo.quotaBuyback) cambi.push({ campo: 'quota_buyback', prima: prima.quotaBuyback, dopo: dopo.quotaBuyback });
  if (prima.finestraBuyback !== dopo.finestraBuyback) {
    cambi.push({ campo: 'finestra_buyback', prima: prima.finestraBuyback, dopo: dopo.finestraBuyback });
  }
  if (jsonCanonico(prima.distribuzione) !== jsonCanonico(dopo.distribuzione)) {
    cambi.push({ campo: 'distribuzione', prima: prima.distribuzione ?? null, dopo: dopo.distribuzione ?? null });
  }
  return cambi;
}

// ───────── Passaggi di mano ─────────

export type EventoPassaggio = 'vendita' | 'buyback' | 'ritiro' | 'cambio_proprietario';

/**
 * Evento di una carta seguita da un passaggio di mano: vendita sul mercato (con prezzo),
 * rivendita alla piattaforma, ritiro fisico o semplice cambio di proprietario.
 */
export function eventoPassaggio(tipo: TipoMovimento, prezzoMicro: number | null): EventoPassaggio {
  if (tipo === 'buyback') return 'buyback';
  if (tipo === 'ritiro') return 'ritiro';
  if ((tipo === 'vendita' || tipo === 'acquisto_mercato') && prezzoMicro !== null) return 'vendita';
  return 'cambio_proprietario';
}
