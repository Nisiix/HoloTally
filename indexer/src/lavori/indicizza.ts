/**
 * Lavoro `indicizza`: legge in modo incrementale gli indirizzi seguiti in scadenza
 * (stato_indicizzatore.prossima_lettura <= adesso), scrive i movimenti e pianifica la lettura
 * successiva in base al piano migliore tra gli utenti che seguono l'indirizzo.
 * Stati e piani viaggiano a lotti alla fine dell'esecuzione: il costo in richieste al Worker non
 * cresce con il numero di indirizzi (docs/INDICIZZATORE.md, «Richieste al giorno»).
 * Il primo caricamento recupera lo storico una sola volta, anche in più esecuzioni.
 */
import { REGOLE_PIANO, type Chain, type Piano } from '@holotally/core';
import { Registro } from '../registro.ts';
import type { ClientSolana } from '../rpc/solana.ts';
import type { ClientEvm } from '../rpc/evm.ts';
import { Limitatore } from '../rpc/limitatore.ts';
import { leggiSolana } from '../lettura/solana.ts';
import { leggiEvm } from '../lettura/evm.ts';
import { applicaCondizioni } from '../lettura/condizioni.ts';
import { codificaCursoreSolana, leggiCursoreEvm, leggiCursoreSolana } from '../lettura/cursori.ts';
import { CHAIN_EVM, PAGINE_STORICO_SOLANA, PARAMETRI_EVM } from '../lettura/parametri.ts';
import type { MovimentoDecodificato, OpzioniDecodifica } from '../decodificatori/tipi.ts';
import { scopriClawMachine, scopriCourtyard } from '../scoperta.ts';
import { messaggioErrore, type Log } from '../log.ts';
import type { RepositoryImpostazioni, RepositoryMovimenti, RepositoryRegistro, RepositoryStato, StatoIndirizzo } from '../repository/tipi.ts';

export interface DipendenzeIndicizza {
  repo: RepositoryRegistro & RepositoryMovimenti & RepositoryStato & RepositoryImpostazioni;
  clienti: { solana?: ClientSolana; polygon?: ClientEvm; base?: ClientEvm };
  log: Log;
  ora?: () => Date;
  /** Chiamata finale agli avvisi del Worker (best effort). */
  notificaAvvisi?: () => Promise<void>;
  /** Indirizzi letti al massimo in un'esecuzione. */
  limite?: number;
  /** Oltre questa durata non si avviano nuove letture (le restanti restano in coda). */
  durataMassimaMs?: number;
  concorrenza?: number;
  opzioni?: OpzioniDecodifica;
}

export interface RiepilogoIndicizza {
  letti: number;
  errori: number;
  movimenti: number;
  rinviati: number;
}

/** Prossima lettura senza utenti che seguono l'indirizzo. */
const MINUTI_SENZA_SEGUACI = 24 * 60;
/** Durante il primo caricamento dello storico si riprende alla prossima esecuzione utile. */
const MINUTI_STORICO_IN_CORSO = 1;
const MINUTI_ERRORE_BASE = 5;
const MINUTI_ERRORE_MASSIMI = 24 * 60;
const CHIAVE_SCOPERTA_CLAW = 'indicizzatore_scoperta_claw_beezie';

const piuMinuti = (ora: Date, minuti: number) => new Date(ora.getTime() + minuti * 60_000).toISOString();

export function attesaDopoErrori(errori: number): number {
  return Math.min(MINUTI_ERRORE_MASSIMI, MINUTI_ERRORE_BASE * 2 ** Math.max(0, errori - 1));
}

interface ContestoEsecuzione {
  deps: DipendenzeIndicizza;
  registro: Registro;
  teste: Partial<Record<'polygon' | 'base', Promise<number>>>;
  /** Ultimo blocco coperto dalla scoperta delle claw machine: le letture su Base non lo superano. */
  limiteBase: number | null;
}

interface Lettura {
  movimenti: MovimentoDecodificato[];
  cursore: string;
  storicoCompleto: boolean;
}

function testa(ctx: ContestoEsecuzione, chain: 'polygon' | 'base', client: ClientEvm): Promise<number> {
  ctx.teste[chain] ??= client.numeroBlocco();
  return ctx.teste[chain]!;
}

async function leggiStato(s: StatoIndirizzo, ctx: ContestoEsecuzione): Promise<Lettura> {
  const { deps, registro } = ctx;
  const opzioni = deps.opzioni ? { opzioni: deps.opzioni } : {};
  if (s.chain === 'solana') {
    const r = await leggiSolana({
      client: deps.clienti.solana!, wallet: s.indirizzo, registro, cursore: leggiCursoreSolana(s.ultimoCursore),
      massimoPagineStorico: PAGINE_STORICO_SOLANA, ...opzioni,
    });
    return { movimenti: r.movimenti, cursore: codificaCursoreSolana(r.cursore), storicoCompleto: r.storicoCompleto };
  }
  const chain = s.chain;
  const client = deps.clienti[chain]!;
  const parametri = PARAMETRI_EVM[chain];
  const stabile = (await testa(ctx, chain, client)) - parametri.conferme;
  const limite = chain === 'base' && ctx.limiteBase !== null ? Math.min(stabile, ctx.limiteBase) : stabile;
  const ultimo = leggiCursoreEvm(s.ultimoCursore) ?? parametri.bloccoIniziale - 1;
  const da = ultimo + 1;
  const a = Math.min(limite, da + parametri.blocchiPerLettura - 1);
  const r = await leggiEvm({ client, chain, wallet: s.indirizzo, registro, daBlocco: da, aBlocco: a, ...opzioni });
  return { movimenti: r.movimenti, cursore: String(Math.max(ultimo, a)), storicoCompleto: s.storicoCompleto || a >= stabile };
}

interface LetturaRiuscita {
  stato: StatoIndirizzo;
  lettura: Lettura;
  ora: Date;
}

/** Intervallo più breve tra i piani: si usa se i piani non si possono leggere, così nessun utente Pro aspetta di più. */
const MINUTI_PIANO_IGNOTO = Math.min(...Object.values(REGOLE_PIANO).map((r) => r.aggiornamentoMinuti));

/**
 * Stati delle letture riuscite con la prossima lettura: 1 minuto se lo storico non è completo, altrimenti
 * secondo il piano migliore tra chi segue l'indirizzo, chiesto per tutti gli indirizzi con una sola chiamata.
 */
async function statiDopoLetture(riuscite: readonly LetturaRiuscita[], deps: DipendenzeIndicizza): Promise<StatoIndirizzo[]> {
  const completi = riuscite.filter((r) => r.lettura.storicoCompleto);
  let piani: (Piano | null | undefined)[] = [];
  if (completi.length > 0) {
    try {
      piani = await deps.repo.pianiMigliori(completi.map((r) => ({ chain: r.stato.chain, indirizzo: r.stato.indirizzo })));
    } catch (e) {
      deps.log.errore('piani_non_letti', e, { indirizzi: completi.length });
    }
  }
  const pianoDi = new Map(completi.map((r, i) => [r, piani[i]]));
  return riuscite.map((r) => {
    const { stato: s, lettura, ora } = r;
    let minuti = MINUTI_STORICO_IN_CORSO;
    if (lettura.storicoCompleto) {
      const piano = pianoDi.get(r);
      minuti = piano === undefined ? MINUTI_PIANO_IGNOTO : piano === null ? MINUTI_SENZA_SEGUACI : REGOLE_PIANO[piano].aggiornamentoMinuti;
    }
    return {
      ...s, ultimoCursore: lettura.cursore, storicoCompleto: lettura.storicoCompleto, ultimaLettura: ora.toISOString(),
      prossimaLettura: piuMinuti(ora, minuti), erroriConsecutivi: 0, ultimoErrore: null,
    };
  });
}

/** Scoperta di minter, operatori e claw machine: un errore non blocca le letture. */
async function scopri(ctx: ContestoEsecuzione, ora: Date): Promise<void> {
  const { deps, registro } = ctx;
  const { polygon, base } = deps.clienti;
  if (polygon) {
    try {
      const nuove = await scopriCourtyard(polygon, registro, ora);
      if (nuove.length > 0) await deps.repo.salvaIndirizzi(nuove);
      deps.log.info('scoperta_courtyard', { nuovi: nuove.length });
    } catch (e) {
      deps.log.errore('scoperta_courtyard_fallita', e);
    }
  }
  if (base && registro.indirizzi({ piattaforma: 'beezie', chain: 'base', ruolo: 'factory' }).length > 0) {
    try {
      const salvato = await deps.repo.leggiImpostazione<{ blocco: number }>(CHIAVE_SCOPERTA_CLAW);
      const da = (salvato?.blocco ?? PARAMETRI_EVM.base.bloccoIniziale - 1) + 1;
      const a = Math.min(await testa(ctx, 'base', base), da + PARAMETRI_EVM.base.blocchiPerLettura * 5 - 1);
      const nuove = await scopriClawMachine(base, registro, da, a);
      if (nuove.length > 0) await deps.repo.salvaIndirizzi(nuove);
      await deps.repo.scriviImpostazione(CHIAVE_SCOPERTA_CLAW, { blocco: Math.max(a, da - 1) });
      ctx.limiteBase = Math.max(a, da - 1);
      deps.log.info('scoperta_claw', { nuovi: nuove.length });
    } catch (e) {
      // Senza scoperta aggiornata non si legge Base oltre l'ultimo blocco coperto.
      const salvato = await deps.repo.leggiImpostazione<{ blocco: number }>(CHIAVE_SCOPERTA_CLAW).catch(() => null);
      ctx.limiteBase = salvato?.blocco ?? PARAMETRI_EVM.base.bloccoIniziale - 1;
      deps.log.errore('scoperta_claw_fallita', e);
    }
  }
}

export async function indicizza(deps: DipendenzeIndicizza): Promise<RiepilogoIndicizza> {
  const orologio = deps.ora ?? (() => new Date());
  const inizio = orologio();
  const riepilogo: RiepilogoIndicizza = { letti: 0, errori: 0, movimenti: 0, rinviati: 0 };
  const chainAttive = (['solana', ...CHAIN_EVM] as const).filter((c) => deps.clienti[c]) as Chain[];
  // Le segnalazioni dei decodificatori (token non registrato, prezzo del pack non noto…) si contano e si registrano.
  const segnalazioni: Record<string, number> = {};
  const segnala = (motivo: string) => { segnalazioni[motivo] = (segnalazioni[motivo] ?? 0) + 1; };
  const depsConSegnalazioni = { ...deps, opzioni: { ...deps.opzioni, segnala } };
  const ctx: ContestoEsecuzione = {
    deps: depsConSegnalazioni, registro: new Registro(await deps.repo.caricaRegistro()), teste: {}, limiteBase: null,
  };
  await scopri(ctx, inizio);

  const stati = await deps.repo.statiDaLeggere(inizio, deps.limite ?? 200, chainAttive);
  const limitatore = new Limitatore(deps.concorrenza ?? 3);
  const durataMassima = deps.durataMassimaMs ?? 4 * 60_000;

  // Stati e piani si raccolgono durante l'esecuzione e si scrivono alla fine con poche richieste a lotti
  // (limite di richieste del piano Workers Free). I movimenti si scrivono subito, indirizzo per indirizzo:
  // se la scrittura finale degli stati non riesce, gli indirizzi restano in scadenza e la rilettura non duplica.
  const riuscite: LetturaRiuscita[] = [];
  const conErrore: StatoIndirizzo[] = [];

  await Promise.all(stati.map((s) => limitatore.esegui(async () => {
    const ora = orologio();
    if (ora.getTime() - inizio.getTime() > durataMassima) {
      riepilogo.rinviati++;
      return;
    }
    try {
      const lettura = await leggiStato(s, ctx);
      const movimenti = await applicaCondizioni(lettura.movimenti, (w, p) => deps.repo.haAcquistiPack(w, p));
      await deps.repo.salvaMovimenti(movimenti);
      riuscite.push({ stato: s, lettura, ora });
      riepilogo.letti++;
      riepilogo.movimenti += movimenti.length;
    } catch (e) {
      riepilogo.errori++;
      const errori = s.erroriConsecutivi + 1;
      deps.log.errore('lettura_fallita', e, { chain: s.chain, erroriConsecutivi: errori });
      conErrore.push({
        ...s, erroriConsecutivi: errori, ultimoErrore: messaggioErrore(e), prossimaLettura: piuMinuti(ora, attesaDopoErrori(errori)),
      });
    }
  })));

  const aggiornati = [...(await statiDopoLetture(riuscite, deps)), ...conErrore];
  // Se gli stati non si scrivono, gli avvisi partono lo stesso e il lavoro fallisce alla fine (visibile su Actions).
  let erroreStati: unknown = null;
  if (aggiornati.length > 0) {
    try {
      await deps.repo.aggiornaStati(aggiornati);
    } catch (e) {
      erroreStati = e;
      deps.log.errore('stati_non_aggiornati', e, { stati: aggiornati.length });
    }
  }

  if (deps.notificaAvvisi) {
    try {
      await deps.notificaAvvisi();
    } catch (e) {
      deps.log.errore('avvisi_non_chiamati', e);
    }
  }
  if (Object.keys(segnalazioni).length > 0) deps.log.warn('segnalazioni_decodifica', segnalazioni);
  deps.log.info('fine', { ...riepilogo, inCoda: stati.length, durataMs: orologio().getTime() - inizio.getTime() });
  if (erroreStati !== null) throw erroreStati;
  return riepilogo;
}
