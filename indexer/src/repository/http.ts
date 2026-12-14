/**
 * Repository dell'indicizzatore su HTTP: chiama l'API interna del Worker Cloudflare
 * (`/api/interno/indicizzatore`, contratto in docs/API.md), che scrive su D1.
 * Autenticazione `Authorization: Bearer <INDICIZZATORE_TOKEN>`, corpi JSON, lotti entro i limiti
 * del server (voci per chiamata e byte del corpo), timeout e nuovi tentativi con attesa crescente
 * su 429/5xx/errori di rete: le scritture del Worker sono idempotenti, quindi ripeterle è sicuro.
 * Gli errori riportano operazione, stato e codice dell'API: mai URL, token, indirizzi o importi.
 */
import type { Chain, IndirizzoPiattaforma, Movimento, Piano, Piattaforma } from '@holotally/core';
import { ErroreHttp, ritentabile, scarica, type OpzioniScarica } from '../http.ts';
import type {
  CambioGiorno, CartaDaAggiornare, ControlloTotale, DatiCarta, IndirizzoChain, NuovaRegola, RepositoryIndicizzatore, SorgenteRegole, StatoIndirizzo,
} from './tipi.ts';

export const PERCORSO_INDICIZZATORE = '/api/interno/indicizzatore';

/** Limiti del server (worker/src/rotte/indicizzatore.ts). */
export const LIMITI_API = {
  voci: 500,
  cambi: 1000,
  controlli: 100,
  carte: 100,
  byte: 256_000,
  byteGrandi: 1_000_000,
} as const;

/** Margine per l'involucro `{"chiave":[...]}` attorno alle voci. */
const MARGINE_BYTE = 100;

export interface OpzioniRepositoryHttp {
  /** URL del Worker, es. https://holotally.<account>.workers.dev (HOLOTALLY_API_URL). */
  apiUrl: string;
  /** INDICIZZATORE_TOKEN. */
  token: string;
  fetch?: typeof fetch;
  attendi?: (ms: number) => Promise<void>;
  timeoutMs?: number;
  tentativi?: number;
  attesaBaseMs?: number;
}

export class ErroreApiIndicizzatore extends Error {
  readonly operazione: string;
  readonly stato: number | null;
  readonly codice: string | null;
  constructor(operazione: string, messaggio: string, stato: number | null = null, codice: string | null = null) {
    super(`${operazione}: ${messaggio}`);
    this.name = 'ErroreApiIndicizzatore';
    this.operazione = operazione;
    this.stato = stato;
    this.codice = codice;
  }
}

/** Indicazione per chi legge il log quando l'errore dipende dalla configurazione. */
function suggerimento(e: ErroreHttp): string {
  if (e.stato === 401 || e.stato === 403) return ' (token rifiutato: controlla INDICIZZATORE_TOKEN)';
  if (e.codice === 'servizio_non_configurato') return ' (INDICIZZATORE_TOKEN non configurato sul Worker)';
  if (e.stato === 404) return ' (percorso assente: controlla HOLOTALLY_API_URL e la versione del Worker)';
  return '';
}

/** Un token non configurato sul Worker non si risolve ripetendo la richiesta. */
const ritentaApi = (e: ErroreHttp) => e.codice !== 'servizio_non_configurato' && ritentabile(e);

const byteJson = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;

/** Divide le voci in lotti con al massimo `maxVoci` voci e un corpo JSON entro `maxByte`. */
export function aLotti<T>(voci: readonly T[], maxVoci: number, maxByte: number): T[][] {
  const limite = maxByte - MARGINE_BYTE;
  const lotti: T[][] = [];
  let lotto: T[] = [];
  let byte = 0;
  for (const voce of voci) {
    const dimensione = byteJson(voce) + 1; // più la virgola
    if (dimensione > limite) throw new RangeError(`Voce di ${dimensione} byte oltre il limite del corpo (${maxByte})`);
    if (lotto.length > 0 && (lotto.length >= maxVoci || byte + dimensione > limite)) {
      lotti.push(lotto);
      lotto = [];
      byte = 0;
    }
    lotto.push(voce);
    byte += dimensione;
  }
  if (lotto.length > 0) lotti.push(lotto);
  return lotti;
}

function richiedi<T>(condizione: boolean, operazione: string, valore: T): T {
  if (!condizione) throw new ErroreApiIndicizzatore(operazione, 'risposta non valida');
  return valore;
}

const eTestoONull = (v: unknown): v is string | null => v === null || typeof v === 'string';

export class RepositoryHttp implements RepositoryIndicizzatore {
  readonly #base: string;
  readonly #token: string;
  readonly #rete: OpzioniScarica;
  /** Coppie wallet|piattaforma con acquisti già confermati: un acquisto salvato non sparisce. */
  readonly #conAcquisti = new Set<string>();

  constructor(o: OpzioniRepositoryHttp) {
    this.#base = `${o.apiUrl.replace(/\/+$/, '')}${PERCORSO_INDICIZZATORE}`;
    this.#token = o.token;
    this.#rete = {
      timeoutMs: o.timeoutMs ?? 30_000,
      tentativi: o.tentativi ?? 4,
      attesaBaseMs: o.attesaBaseMs ?? 1_000,
      ...(o.fetch ? { fetch: o.fetch } : {}),
      ...(o.attendi ? { attendi: o.attendi } : {}),
    };
  }

  async #chiama<T>(operazione: string, metodo: 'GET' | 'POST' | 'PUT', percorso: string, corpo?: unknown): Promise<T> {
    try {
      return await scarica<T>(`${this.#base}${percorso}`, {
        ...this.#rete,
        metodo,
        intestazioni: {
          authorization: `Bearer ${this.#token}`,
          ...(corpo === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(corpo === undefined ? {} : { corpo: JSON.stringify(corpo) }),
        erroreJson: true,
        ritenta: ritentaApi,
      });
    } catch (e) {
      if (e instanceof ErroreHttp) throw new ErroreApiIndicizzatore(operazione, `${e.message}${suggerimento(e)}`, e.stato, e.codice);
      throw e;
    }
  }

  /** Invia le voci a lotti alla stessa rotta, una chiamata per lotto, in ordine. */
  async #aLotti<T>(operazione: string, percorso: string, chiave: string, voci: readonly T[], maxVoci: number, maxByte: number): Promise<void> {
    for (const lotto of aLotti(voci, maxVoci, maxByte)) await this.#chiama(operazione, 'POST', percorso, { [chiave]: lotto });
  }

  // ───────── Registro ─────────
  async caricaRegistro(): Promise<IndirizzoPiattaforma[]> {
    const r = await this.#chiama<{ indirizzi?: unknown }>('registro', 'GET', '/registro');
    return richiedi(Array.isArray(r?.indirizzi), 'registro', r?.indirizzi as IndirizzoPiattaforma[]);
  }

  async salvaIndirizzi(voci: readonly IndirizzoPiattaforma[]): Promise<void> {
    const righe = voci.map((v) => ({
      piattaforma: v.piattaforma, chain: v.chain, indirizzo: v.indirizzo, ruolo: v.ruolo, validoDa: v.validoDa, validoA: v.validoA, fonte: v.fonte,
    }));
    await this.#aLotti('salva_indirizzi', '/indirizzi', 'voci', righe, LIMITI_API.voci, LIMITI_API.byte);
  }

  // ───────── Movimenti ─────────
  async salvaMovimenti(movimenti: readonly Movimento[]): Promise<void> {
    const righe = movimenti.map((m) => ({
      chain: m.chain, tx: m.tx, indiceEvento: m.indiceEvento, data: m.data, wallet: m.wallet, piattaforma: m.piattaforma, tipo: m.tipo,
      importoMicro: m.importoMicro, token: m.token, stimato: m.stimato, cartaRif: m.cartaRif ?? null, controparte: m.controparte ?? null,
    }));
    await this.#aLotti('salva_movimenti', '/movimenti', 'movimenti', righe, LIMITI_API.voci, LIMITI_API.byteGrandi);
  }

  async haAcquistiPack(wallet: string, piattaforma: Piattaforma): Promise<boolean> {
    const chiave = `${wallet}|${piattaforma}`;
    if (this.#conAcquisti.has(chiave)) return true;
    const r = await this.#chiama<{ presenti?: unknown }>('acquisti_pack', 'POST', '/acquisti-pack', { wallet, piattaforma });
    const presenti = richiedi(typeof r?.presenti === 'boolean', 'acquisti_pack', r?.presenti as boolean);
    if (presenti) this.#conAcquisti.add(chiave);
    return presenti;
  }

  // ───────── Stato dell'indicizzatore ─────────
  async statiDaLeggere(ora: Date, limite: number, chain: readonly Chain[]): Promise<StatoIndirizzo[]> {
    if (chain.length === 0 || limite < 1) return [];
    const r = await this.#chiama<{ stati?: unknown }>('stati_da_leggere', 'POST', '/stati/da-leggere', {
      ora: ora.toISOString(), limite: Math.min(Math.floor(limite), LIMITI_API.voci), chain: [...new Set(chain)],
    });
    return richiedi(Array.isArray(r?.stati), 'stati_da_leggere', r?.stati as StatoIndirizzo[]);
  }

  async aggiornaStati(stati: readonly StatoIndirizzo[]): Promise<void> {
    const righe: StatoIndirizzo[] = stati.map((s) => ({
      chain: s.chain, indirizzo: s.indirizzo, ultimoCursore: s.ultimoCursore, storicoCompleto: s.storicoCompleto, ultimaLettura: s.ultimaLettura,
      prossimaLettura: s.prossimaLettura, erroriConsecutivi: s.erroriConsecutivi, ultimoErrore: s.ultimoErrore,
    }));
    await this.#aLotti('aggiorna_stati', '/stati', 'stati', righe, LIMITI_API.voci, LIMITI_API.byte);
  }

  async pianiMigliori(indirizzi: readonly IndirizzoChain[]): Promise<(Piano | null)[]> {
    const piani: (Piano | null)[] = [];
    const righe = indirizzi.map((x) => ({ chain: x.chain, indirizzo: x.indirizzo }));
    for (const lotto of aLotti(righe, LIMITI_API.voci, LIMITI_API.byte)) {
      const r = await this.#chiama<{ piani?: unknown }>('piani_migliori', 'POST', '/piani', { indirizzi: lotto });
      const validi = Array.isArray(r?.piani) && r.piani.length === lotto.length && r.piani.every((p) => p === null || p === 'free' || p === 'pro');
      piani.push(...richiedi(validi, 'piani_migliori', r?.piani as (Piano | null)[]));
    }
    return piani;
  }

  // ───────── Impostazioni ─────────
  async leggiImpostazione<T>(chiave: string): Promise<T | null> {
    const r = await this.#chiama<{ valore?: T | null }>('leggi_impostazione', 'GET', `/impostazioni/${encodeURIComponent(chiave)}`);
    return richiedi(r !== null && typeof r === 'object' && 'valore' in r, 'leggi_impostazione', r?.valore ?? null);
  }

  async scriviImpostazione(chiave: string, valore: unknown): Promise<void> {
    await this.#chiama('scrivi_impostazione', 'PUT', `/impostazioni/${encodeURIComponent(chiave)}`, { valore: valore ?? null });
  }

  // ───────── Cambi ─────────
  async ultimoGiornoCambio(): Promise<string | null> {
    const r = await this.#chiama<{ giorno?: unknown }>('ultimo_cambio', 'GET', '/cambi/ultimo');
    return richiedi(eTestoONull(r?.giorno), 'ultimo_cambio', r?.giorno as string | null);
  }

  async salvaCambi(cambi: readonly CambioGiorno[]): Promise<void> {
    const righe = cambi.map((c) => ({ giorno: c.giorno, eurPerUsd: c.eurPerUsd, fonte: c.fonte }));
    await this.#aLotti('salva_cambi', '/cambi', 'cambi', righe, LIMITI_API.cambi, LIMITI_API.byte);
  }

  // ───────── Controllo dei totali ─────────
  async totaleAcquistiGiorno(giorno: string, piattaforma: Piattaforma): Promise<number> {
    const r = await this.#chiama<{ totaleMicro?: unknown }>('totale_giorno', 'POST', '/controlli/totale-giorno', { giorno, piattaforma });
    return richiedi(typeof r?.totaleMicro === 'number' && Number.isFinite(r.totaleMicro), 'totale_giorno', r?.totaleMicro as number);
  }

  async salvaControlli(controlli: readonly ControlloTotale[]): Promise<void> {
    const righe = controlli.map((c) => ({
      giorno: c.giorno, piattaforma: c.piattaforma, totaleIndiceMicro: c.totaleIndiceMicro, totaleDefillamaUsd: c.totaleDefillamaUsd,
      scartoQuota: c.scartoQuota, allarme: c.allarme,
    }));
    await this.#aLotti('salva_controlli', '/controlli', 'controlli', righe, LIMITI_API.controlli, LIMITI_API.byte);
  }

  // ───────── Regole dei pack ─────────
  async sorgentiAttive(): Promise<SorgenteRegole[]> {
    const r = await this.#chiama<{ sorgenti?: unknown }>('sorgenti', 'GET', '/regole/sorgenti');
    return richiedi(Array.isArray(r?.sorgenti), 'sorgenti', r?.sorgenti as SorgenteRegole[]);
  }

  async ultimoHash(piattaforma: Piattaforma, packSlug: string): Promise<string | null> {
    const r = await this.#chiama<{ hash?: unknown }>('ultimo_hash', 'POST', '/regole/ultimo-hash', { piattaforma, packSlug });
    return richiedi(eTestoONull(r?.hash), 'ultimo_hash', r?.hash as string | null);
  }

  async inserisciRegola(regola: NuovaRegola): Promise<void> {
    const { piattaforma, packSlug, nome, urlFonte, lettoIl, prezzoMicro, hash } = regola;
    await this.#chiama('inserisci_regola', 'POST', '/regole', { regola: { piattaforma, packSlug, nome, urlFonte, lettoIl, prezzoMicro, hash } });
  }

  async segnaLettura(url: string, ora: Date): Promise<void> {
    await this.#chiama('segna_lettura', 'POST', '/regole/lettura', { url, ora: ora.toISOString() });
  }

  // ───────── Carte ─────────
  async carteDaAggiornare(limite: number, primaDi: Date): Promise<CartaDaAggiornare[]> {
    if (limite < 1) return [];
    const r = await this.#chiama<{ carte?: unknown }>('carte_da_aggiornare', 'POST', '/carte/da-aggiornare', {
      limite: Math.min(Math.floor(limite), LIMITI_API.voci), primaDi: primaDi.toISOString(),
    });
    return richiedi(Array.isArray(r?.carte), 'carte_da_aggiornare', r?.carte as CartaDaAggiornare[]);
  }

  async aggiornaCarte(carte: readonly { id: number; dati: DatiCarta }[], ora: Date): Promise<void> {
    const istante = ora.toISOString();
    const righe = carte.map((c) => ({ id: c.id, dati: c.dati, ora: istante }));
    await this.#aLotti('aggiorna_carte', '/carte', 'carte', righe, LIMITI_API.carte, LIMITI_API.byteGrandi);
  }
}
