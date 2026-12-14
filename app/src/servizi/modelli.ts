/** Righe del database convertite nei tipi usati dall'interfaccia e da @holotally/core. */
import {
  PIATTAFORME,
  TIPI_MOVIMENTO,
  CHAIN,
  type Chain,
  type FamigliaIndirizzo,
  type FasciaValore,
  type Limite,
  type Movimento,
  type Piattaforma,
  type TariffaRitiro,
  type TipoMovimento,
} from '@holotally/core';

export type Riga = Record<string, unknown>;

export interface WalletUtente {
  id: string;
  famiglia: FamigliaIndirizzo;
  indirizzo: string;
  etichetta: string | null;
  stato: 'verificato' | 'sola_lettura';
  creato: string;
}

export interface Carta {
  id: number;
  piattaforma: Piattaforma;
  /** Null quando la sorgente non la indica (es. la funzione `certificato`). */
  chain: Chain | null;
  nome: string | null;
  grader: string | null;
  voto: string | null;
  certificato: string | null;
  valoreDichiaratoMicro: number | null;
  ultimaVenditaMicro: number | null;
  ultimaVenditaIl: string | null;
  proprietario: string | null;
  packSlug: string | null;
}

export interface PassaggioCarta {
  id: number;
  chain: Chain;
  tx: string;
  data: string;
  da: string | null;
  a: string | null;
  tipo: TipoMovimento;
  piattaforma: Piattaforma | null;
  prezzoMicro: number | null;
}

export interface RegolaPack {
  id: number;
  piattaforma: Piattaforma;
  packSlug: string;
  nome: string;
  fonte: string;
  lettoIl: string;
  prezzoMicro: number | null;
  fasce: FasciaValore[] | null;
  quotaBuyback: number | null;
  finestraBuyback: string | null;
  hash: string;
}

export interface TariffaRitiroRiga extends TariffaRitiro {
  id: number;
  piattaforma: Piattaforma;
  paese: string;
  fonte: string;
  validoDal: string;
}

export interface Abbonamento {
  stato: string | null;
  intervallo: 'mese' | 'anno' | null;
  scadenza: string | null;
  provaFino: string | null;
  provaUsata: boolean;
}

export interface Preferenze {
  lingua: 'it' | 'en';
  consensoEmail: boolean;
  consensoPush: boolean;
}

function testo(v: unknown): string | null {
  return typeof v === 'string' && v !== '' ? v : null;
}

function numero(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Legge il primo campo presente tra le varianti del nome (snake_case o camelCase). */
function campo(r: Riga, ...nomi: string[]): unknown {
  for (const n of nomi) if (r[n] !== undefined) return r[n];
  return undefined;
}

export function ePiattaforma(v: unknown): v is Piattaforma {
  return typeof v === 'string' && (PIATTAFORME as readonly string[]).includes(v);
}

function eChain(v: unknown): v is Chain {
  return typeof v === 'string' && (CHAIN as readonly string[]).includes(v);
}

function eTipo(v: unknown): v is TipoMovimento {
  return typeof v === 'string' && (TIPI_MOVIMENTO as readonly string[]).includes(v);
}

export function aWallet(r: Riga): WalletUtente {
  return {
    id: String(r.id),
    famiglia: r.famiglia === 'evm' ? 'evm' : 'solana',
    indirizzo: String(r.indirizzo),
    etichetta: testo(r.etichetta),
    stato: r.stato === 'verificato' ? 'verificato' : 'sola_lettura',
    creato: String(r.creato ?? ''),
  };
}

/** Movimento dal database o dalla funzione `anteprima` (accetta entrambi i formati dei nomi). */
export function aMovimento(r: Riga): Movimento | null {
  const chain = campo(r, 'chain');
  const piattaforma = campo(r, 'piattaforma');
  const tipo = campo(r, 'tipo');
  const importo = numero(campo(r, 'importo_micro', 'importoMicro'));
  const data = testo(campo(r, 'data'));
  if (!eChain(chain) || !ePiattaforma(piattaforma) || !eTipo(tipo) || importo === null || !data) return null;
  const carta = campo(r, 'carta_id', 'cartaRif');
  return {
    chain,
    tx: String(campo(r, 'tx') ?? ''),
    indiceEvento: numero(campo(r, 'indice_evento', 'indiceEvento')) ?? 0,
    data,
    wallet: String(campo(r, 'wallet') ?? ''),
    piattaforma,
    tipo,
    importoMicro: importo,
    token: String(campo(r, 'token') ?? 'USDC'),
    stimato: campo(r, 'stimato') === true,
    cartaRif: carta === null || carta === undefined ? null : String(carta),
    controparte: testo(campo(r, 'controparte')),
  };
}

export function aMovimenti(righe: readonly Riga[]): Movimento[] {
  return righe.map(aMovimento).filter((m): m is Movimento => m !== null);
}

export function aCarta(r: Riga): Carta {
  const metadati = (r.metadati && typeof r.metadati === 'object' ? r.metadati : {}) as Riga;
  return {
    id: Number(r.id),
    piattaforma: ePiattaforma(r.piattaforma) ? r.piattaforma : 'collector_crypt',
    chain: eChain(r.chain) ? r.chain : null,
    nome: testo(r.nome),
    grader: testo(r.grader),
    voto: testo(r.voto),
    certificato: testo(r.certificato),
    valoreDichiaratoMicro: numero(campo(r, 'valore_dichiarato_micro', 'valoreDichiaratoMicro')),
    ultimaVenditaMicro: numero(campo(r, 'ultima_vendita_micro', 'ultimaVenditaMicro')),
    ultimaVenditaIl: testo(campo(r, 'ultima_vendita_il', 'ultimaVenditaIl')),
    proprietario: testo(r.proprietario),
    packSlug: testo(campo(metadati, 'pack_slug', 'packSlug')),
  };
}

export function aPassaggio(r: Riga): PassaggioCarta {
  return {
    id: Number(r.id),
    chain: eChain(r.chain) ? r.chain : 'solana',
    tx: String(r.tx ?? ''),
    data: String(r.data),
    da: testo(r.da),
    a: testo(r.a),
    tipo: eTipo(r.tipo) ? r.tipo : 'trasferimento_in',
    piattaforma: ePiattaforma(r.piattaforma) ? r.piattaforma : null,
    prezzoMicro: numero(r.prezzo_micro),
  };
}

/** Distribuzione dei valori di un pack: array di fasce o `{ fasce: [...] }`. Null se non leggibile. */
export function aFasce(v: unknown): FasciaValore[] | null {
  const elenco = Array.isArray(v) ? v : v && typeof v === 'object' ? (v as Riga).fasce : null;
  if (!Array.isArray(elenco) || elenco.length === 0) return null;
  const fasce: FasciaValore[] = [];
  for (const grezza of elenco) {
    if (!grezza || typeof grezza !== 'object') return null;
    const f = grezza as Riga;
    const min = numero(campo(f, 'minUsd', 'min_usd'));
    const p = numero(campo(f, 'probabilita'));
    if (min === null || p === null) return null;
    const medio = numero(campo(f, 'valoreMedioUsd', 'valore_medio_usd'));
    fasce.push({
      minUsd: min,
      maxUsd: numero(campo(f, 'maxUsd', 'max_usd')),
      probabilita: p,
      ...(medio === null ? {} : { valoreMedioUsd: medio }),
    });
  }
  return fasce;
}

function dominio(url: unknown): string {
  try {
    return new URL(String(url)).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function aRegola(r: Riga): RegolaPack {
  return {
    id: Number(r.id),
    piattaforma: ePiattaforma(r.piattaforma) ? r.piattaforma : 'collector_crypt',
    packSlug: String(r.pack_slug ?? ''),
    nome: String(r.nome ?? ''),
    fonte: dominio(r.url_fonte),
    lettoIl: String(r.letto_il ?? ''),
    prezzoMicro: numero(r.prezzo_micro),
    fasce: aFasce(r.distribuzione),
    quotaBuyback: numero(r.quota_buyback),
    finestraBuyback: testo(r.finestra_buyback),
    hash: String(r.hash ?? ''),
  };
}

export function aTariffa(r: Riga): TariffaRitiroRiga {
  return {
    id: Number(r.id),
    piattaforma: ePiattaforma(r.piattaforma) ? r.piattaforma : 'collector_crypt',
    paese: String(r.paese ?? 'IT'),
    spedizioneEur: numero(r.spedizione_eur) ?? 0,
    commissioniEur: numero(r.commissioni_eur) ?? 0,
    sdoganamentoEur: numero(r.sdoganamento_eur) ?? 0,
    dazioQuota: numero(r.dazio_quota) ?? 0,
    ivaQuota: numero(r.iva_quota) ?? 0.22,
    origineUe: r.origine_ue === true,
    fonte: dominio(r.fonte) || String(r.fonte ?? ''),
    validoDal: String(r.valido_dal ?? ''),
  };
}

export function aLimite(r: Riga): Limite {
  return {
    id: String(r.id),
    periodo: r.periodo === 'giorno' || r.periodo === 'settimana' ? r.periodo : 'mese',
    piattaforma: ePiattaforma(r.piattaforma) ? r.piattaforma : null,
    importoEur: numero(r.importo_eur) ?? 0,
    canale: r.canale === 'push' ? 'push' : 'email',
    attivo: r.attivo !== false,
    ultimoAvviso: testo(r.ultimo_avviso),
  };
}

export function aAbbonamento(r: Riga | null): Abbonamento | null {
  if (!r) return null;
  return {
    stato: testo(r.stato),
    intervallo: r.intervallo === 'mese' || r.intervallo === 'anno' ? r.intervallo : null,
    scadenza: testo(r.scadenza),
    provaFino: testo(r.prova_fino),
    provaUsata: r.prova_usata === true,
  };
}

export function aPreferenze(r: Riga | null): Preferenze {
  return {
    lingua: r?.lingua === 'en' ? 'en' : 'it',
    consensoEmail: r?.consenso_email === true,
    consensoPush: r?.consenso_push === true,
  };
}

/** Tabella dei cambi per @holotally/core: "AAAA-MM-GG" → euro per 1 USD. */
export function aTabellaCambi(righe: readonly Riga[]): Map<string, number> {
  const tabella = new Map<string, number>();
  for (const r of righe) {
    const valore = numero(r.eur_per_usd);
    if (typeof r.giorno === 'string' && valore !== null && valore > 0) tabella.set(r.giorno.slice(0, 10), valore);
  }
  return tabella;
}
