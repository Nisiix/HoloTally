/**
 * API interna per l'indicizzatore su GitHub Actions: /api/interno/indicizzatore/...
 * Autenticazione con `Authorization: Bearer <INDICIZZATORE_TOKEN>` confrontato a tempo costante.
 * Le operazioni sono quelle di RepositoryIndicizzatore (indexer/src/repository/tipi.ts), a lotti,
 * con validazione di ogni campo e limiti di dimensione. Contratto: docs/API.md.
 */
import {
  CHAIN,
  PIATTAFORME,
  RUOLI_INDIRIZZO,
  TIPI_MOVIMENTO,
  type IndirizzoPiattaforma,
  type Movimento,
} from '@holotally/core';
import type { CambioGiorno, ControlloTotale, NuovaRegola, StatoIndirizzo } from '../../../indexer/src/repository/tipi.ts';
import { tokenBearer } from '../../../supabase/functions/_shared/auth.ts';
import { ugualiTempoCostante } from '../../../supabase/functions/_shared/cripto.ts';
import { ErroreApi } from '../../../supabase/functions/_shared/http.ts';
import { valore } from '../ambiente.ts';
import type { Ctx } from '../contesto.ts';
import * as idx from '../dati/indicizzatore.ts';
import { leggiRegistro } from '../dati/repository.ts';
import { errore, json, type Azione, type Contesto, type Router } from '../http.ts';
import { eseguiAvvisi } from '../servizi/avvisi.ts';
import {
  booleano,
  dataIso,
  dataIsoFacoltativa,
  elenco,
  giorno,
  leggiCorpoJson,
  nonValido,
  numeroDecimale,
  numeroIntero,
  oggetto,
  scelta,
  testo,
  testoONull,
  type Corpo,
} from '../validazione.ts';

export const BASE_INDICIZZATORE = '/api/interno/indicizzatore';
export const MAX_BYTE_MOVIMENTI = 1_000_000;
export const MAX_BYTE = 256_000;
export const MAX_LOTTO = 500;
const MAX_INTERO = Number.MAX_SAFE_INTEGER;
/** Chiavi di `impostazioni` che l'indicizzatore può scrivere (mai pro_attivo). */
const PREFISSO_SCRIVIBILE = 'indicizzatore_';
const LEGGIBILI = new Set(['pro_attivo']);

/** Esegue l'azione solo con il token dell'indicizzatore: 403 se manca o è sbagliato. */
function protetta(azione: Azione<Ctx>): Azione<Ctx> {
  return (x: Contesto<Ctx>) => {
    const atteso = valore(x.c.env, 'INDICIZZATORE_TOKEN');
    if (!atteso) return errore('servizio_non_configurato');
    const token = tokenBearer(x.req);
    if (token === null || !ugualiTempoCostante(token, atteso)) return errore('non_autenticato', { stato: 403 });
    return azione(x);
  };
}

// ───────── Validazione delle voci ─────────

const indirizzo = (v: unknown, campo: string) => testo(v, campo, 100);
const hashTx = (v: unknown) => testo(v, 'tx', 200);

function voceIndirizzo(v: unknown): IndirizzoPiattaforma {
  const o = oggetto(v, 'voci');
  return {
    piattaforma: scelta(o.piattaforma, 'piattaforma', PIATTAFORME),
    chain: scelta(o.chain, 'chain', CHAIN),
    indirizzo: indirizzo(o.indirizzo, 'indirizzo'),
    ruolo: scelta(o.ruolo, 'ruolo', RUOLI_INDIRIZZO),
    validoDa: o.validoDa === null || o.validoDa === undefined ? null : giorno(o.validoDa, 'validoDa'),
    validoA: o.validoA === null || o.validoA === undefined ? null : giorno(o.validoA, 'validoA'),
    fonte: testo(o.fonte, 'fonte', 500),
  };
}

function voceMovimento(v: unknown): Movimento {
  const o = oggetto(v, 'movimenti');
  const m: Movimento = {
    chain: scelta(o.chain, 'chain', CHAIN),
    tx: hashTx(o.tx),
    indiceEvento: numeroIntero(o.indiceEvento, 'indiceEvento', 0, 1_000_000),
    data: dataIso(o.data, 'data'),
    wallet: indirizzo(o.wallet, 'wallet'),
    piattaforma: scelta(o.piattaforma, 'piattaforma', PIATTAFORME),
    tipo: scelta(o.tipo, 'tipo', TIPI_MOVIMENTO),
    importoMicro: numeroIntero(o.importoMicro, 'importoMicro', 0, MAX_INTERO),
    token: testo(o.token, 'token', 20),
    stimato: booleano(o, 'stimato'),
    cartaRif: testoONull(o.cartaRif, 'cartaRif', 200),
    controparte: testoONull(o.controparte, 'controparte', 100),
  };
  if (m.cartaRif && m.chain !== 'solana' && !/^[^:]+:[^:]+$/.test(m.cartaRif)) nonValido('cartaRif');
  return m;
}

function voceStato(v: unknown): StatoIndirizzo {
  const o = oggetto(v, 'stati');
  return {
    chain: scelta(o.chain, 'chain', CHAIN),
    indirizzo: indirizzo(o.indirizzo, 'indirizzo'),
    ultimoCursore: testoONull(o.ultimoCursore, 'ultimoCursore', 50_000),
    storicoCompleto: booleano(o, 'storicoCompleto'),
    ultimaLettura: dataIsoFacoltativa(o.ultimaLettura, 'ultimaLettura'),
    prossimaLettura: dataIso(o.prossimaLettura, 'prossimaLettura'),
    erroriConsecutivi: numeroIntero(o.erroriConsecutivi, 'erroriConsecutivi', 0, 1_000_000),
    ultimoErrore: testoONull(o.ultimoErrore, 'ultimoErrore', 1000),
  };
}

function voceCambio(v: unknown): CambioGiorno {
  const o = oggetto(v, 'cambi');
  return { giorno: giorno(o.giorno, 'giorno'), eurPerUsd: numeroDecimale(o.eurPerUsd, 'eurPerUsd', 1e-6, 1e6), fonte: testo(o.fonte, 'fonte', 50) };
}

function numeroONull(v: unknown, campo: string, min: number, max: number): number | null {
  return v === null || v === undefined ? null : numeroDecimale(v, campo, min, max);
}

function voceControllo(v: unknown): ControlloTotale {
  const o = oggetto(v, 'controlli');
  return {
    giorno: giorno(o.giorno, 'giorno'),
    piattaforma: scelta(o.piattaforma, 'piattaforma', PIATTAFORME),
    totaleIndiceMicro: numeroIntero(o.totaleIndiceMicro, 'totaleIndiceMicro', 0, MAX_INTERO),
    totaleDefillamaUsd: numeroONull(o.totaleDefillamaUsd, 'totaleDefillamaUsd', 0, 1e15),
    scartoQuota: numeroONull(o.scartoQuota, 'scartoQuota', -1e9, 1e9),
    allarme: booleano(o, 'allarme'),
  };
}

function voceRegola(v: unknown): NuovaRegola {
  const o = oggetto(v, 'regola');
  return {
    piattaforma: scelta(o.piattaforma, 'piattaforma', PIATTAFORME),
    packSlug: testo(o.packSlug, 'packSlug', 100),
    nome: testo(o.nome, 'nome', 300),
    urlFonte: testo(o.urlFonte, 'urlFonte', 1000),
    lettoIl: dataIso(o.lettoIl, 'lettoIl'),
    prezzoMicro: o.prezzoMicro === null || o.prezzoMicro === undefined ? null : numeroIntero(o.prezzoMicro, 'prezzoMicro', 0, MAX_INTERO),
    hash: testo(o.hash, 'hash', 200),
  };
}

function voceCarta(v: unknown): idx.AggiornamentoCarta {
  const o = oggetto(v, 'carte');
  const d = oggetto(o.dati, 'dati');
  const metadati = oggetto(d.metadati, 'metadati');
  if (JSON.stringify(metadati).length > 20_000) nonValido('metadati');
  return {
    id: numeroIntero(o.id, 'id', 1, MAX_INTERO),
    ora: dataIso(o.ora, 'ora'),
    dati: {
      nome: testoONull(d.nome, 'nome', 300),
      grader: testoONull(d.grader, 'grader', 50),
      voto: testoONull(d.voto, 'voto', 50),
      certificato: testoONull(d.certificato, 'certificato', 50),
      valoreDichiaratoMicro: d.valoreDichiaratoMicro === null || d.valoreDichiaratoMicro === undefined
        ? null
        : numeroIntero(d.valoreDichiaratoMicro, 'valoreDichiaratoMicro', 0, MAX_INTERO),
      metadati,
    },
  };
}

function chiaveImpostazione(v: string | undefined, scrittura: boolean): string {
  if (!v || !/^[a-z0-9_]{1,80}$/.test(v)) nonValido('chiave');
  if (v.startsWith(PREFISSO_SCRIVIBILE) || (!scrittura && LEGGIBILI.has(v))) return v;
  throw new ErroreApi('input_non_valido', 'Chiave non consentita.');
}

const corpo = (req: Request, max = MAX_BYTE): Promise<Corpo> => leggiCorpoJson(req, max);

export function rotteIndicizzatore(r: Router<Ctx>): Router<Ctx> {
  const B = BASE_INDICIZZATORE;
  return r
    .get(`${B}/registro`, protetta(async ({ c }) => json({ indirizzi: await leggiRegistro(c.env.DB)() })))
    .post(`${B}/indirizzi`, protetta(async ({ c, req }) => {
      const voci = elenco((await corpo(req)).voci, 'voci', MAX_LOTTO, voceIndirizzo);
      await idx.salvaIndirizzi(c.env.DB, voci);
      return json({ ok: true });
    }))
    .post(`${B}/movimenti`, protetta(async ({ c, req }) => {
      const movimenti = elenco((await corpo(req, MAX_BYTE_MOVIMENTI)).movimenti, 'movimenti', MAX_LOTTO, voceMovimento);
      return json({ salvati: await idx.salvaMovimenti(c.env.DB, movimenti) });
    }))
    .post(`${B}/acquisti-pack`, protetta(async ({ c, req }) => {
      const o = await corpo(req);
      const presenti = await idx.haAcquistiPack(c.env.DB, indirizzo(o.wallet, 'wallet'), scelta(o.piattaforma, 'piattaforma', PIATTAFORME));
      return json({ presenti });
    }))
    .post(`${B}/stati/da-leggere`, protetta(async ({ c, req }) => {
      const o = await corpo(req);
      const chain = elenco(o.chain, 'chain', CHAIN.length, (v) => scelta(v, 'chain', CHAIN));
      const stati = await idx.statiDaLeggere(c.env.DB, new Date(dataIso(o.ora, 'ora')), numeroIntero(o.limite, 'limite', 1, MAX_LOTTO), chain);
      return json({ stati });
    }))
    .post(`${B}/stati`, protetta(async ({ c, req }) => {
      const stati = elenco((await corpo(req)).stati, 'stati', MAX_LOTTO, voceStato);
      return json({ aggiornati: await idx.aggiornaStati(c.env.DB, stati) });
    }))
    .post(`${B}/piani`, protetta(async ({ c, req }) => {
      const indirizzi = elenco((await corpo(req)).indirizzi, 'indirizzi', MAX_LOTTO, (v) => {
        const o = oggetto(v, 'indirizzi');
        return { chain: scelta(o.chain, 'chain', CHAIN), indirizzo: indirizzo(o.indirizzo, 'indirizzo') };
      });
      return json({ piani: await idx.pianiMigliori(c.env.DB, indirizzi) });
    }))
    .get(`${B}/impostazioni/:chiave`, protetta(async ({ c, parametri }) =>
      json({ valore: await idx.leggiImpostazione(c.env.DB, chiaveImpostazione(parametri.chiave, false)) })))
    .put(`${B}/impostazioni/:chiave`, protetta(async ({ c, req, parametri }) => {
      const chiave = chiaveImpostazione(parametri.chiave, true);
      const o = await corpo(req, 10_000);
      if (!('valore' in o)) nonValido('valore');
      await idx.scriviImpostazione(c.env.DB, chiave, o.valore, c.d.ora());
      return json({ ok: true });
    }))
    .get(`${B}/cambi/ultimo`, protetta(async ({ c }) => json({ giorno: await idx.ultimoGiornoCambio(c.env.DB) })))
    .post(`${B}/cambi`, protetta(async ({ c, req }) => {
      await idx.salvaCambi(c.env.DB, elenco((await corpo(req)).cambi, 'cambi', 1000, voceCambio));
      return json({ ok: true });
    }))
    .post(`${B}/controlli/totale-giorno`, protetta(async ({ c, req }) => {
      const o = await corpo(req);
      const totaleMicro = await idx.totaleAcquistiGiorno(c.env.DB, giorno(o.giorno, 'giorno'), scelta(o.piattaforma, 'piattaforma', PIATTAFORME));
      return json({ totaleMicro });
    }))
    .post(`${B}/controlli`, protetta(async ({ c, req }) => {
      await idx.salvaControlli(c.env.DB, elenco((await corpo(req)).controlli, 'controlli', 100, voceControllo));
      return json({ ok: true });
    }))
    .get(`${B}/regole/sorgenti`, protetta(async ({ c }) => json({ sorgenti: await idx.sorgentiAttive(c.env.DB) })))
    .post(`${B}/regole/ultimo-hash`, protetta(async ({ c, req }) => {
      const o = await corpo(req);
      return json({ hash: await idx.ultimoHash(c.env.DB, scelta(o.piattaforma, 'piattaforma', PIATTAFORME), testo(o.packSlug, 'packSlug', 100)) });
    }))
    .post(`${B}/regole`, protetta(async ({ c, req }) => {
      await idx.inserisciRegola(c.env.DB, voceRegola((await corpo(req)).regola));
      return json({ ok: true });
    }))
    .post(`${B}/regole/lettura`, protetta(async ({ c, req }) => {
      const o = await corpo(req);
      await idx.segnaLettura(c.env.DB, testo(o.url, 'url', 1000), new Date(dataIso(o.ora, 'ora')));
      return json({ ok: true });
    }))
    .post(`${B}/carte/da-aggiornare`, protetta(async ({ c, req }) => {
      const o = await corpo(req);
      const carte = await idx.carteDaAggiornare(c.env.DB, numeroIntero(o.limite, 'limite', 1, MAX_LOTTO), new Date(dataIso(o.primaDi, 'primaDi')));
      return json({ carte });
    }))
    .post(`${B}/carte`, protetta(async ({ c, req }) => {
      const carte = elenco((await corpo(req, MAX_BYTE_MOVIMENTI)).carte, 'carte', 100, voceCarta);
      return json({ aggiornate: await idx.aggiornaCarte(c.env.DB, carte) });
    }))
    .post(`${B}/avvisi`, protetta(async ({ c }) => json(await eseguiAvvisi(c.env, c.d, c.log))));
}
