/**
 * Lavoro `indicizza`: legge in modo incrementale gli indirizzi seguiti in scadenza
 * (stato_indicizzatore.prossima_lettura <= adesso), scrive i movimenti e pianifica la lettura
 * successiva in base al piano migliore tra gli utenti che seguono l'indirizzo.
 * Il primo caricamento recupera lo storico una sola volta, anche in più esecuzioni.
 */
import { REGOLE_PIANO, type Chain } from '@holotally/core';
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
  /** Chiamata finale all'Edge Function avvisi (best effort). */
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

async function prossimaLettura(s: StatoIndirizzo, lettura: Lettura, ora: Date, deps: DipendenzeIndicizza): Promise<string> {
  if (!lettura.storicoCompleto) return piuMinuti(ora, MINUTI_STORICO_IN_CORSO);
  const piano = await deps.repo.pianoMigliore(s.chain, s.indirizzo);
  return piuMinuti(ora, piano === null ? MINUTI_SENZA_SEGUACI : REGOLE_PIANO[piano].aggiornamentoMinuti);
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
      await deps.repo.aggiornaStato({
        ...s, ultimoCursore: lettura.cursore, storicoCompleto: lettura.storicoCompleto, ultimaLettura: ora.toISOString(),
        prossimaLettura: await prossimaLettura(s, lettura, ora, deps), erroriConsecutivi: 0, ultimoErrore: null,
      });
      riepilogo.letti++;
      riepilogo.movimenti += movimenti.length;
    } catch (e) {
      riepilogo.errori++;
      const errori = s.erroriConsecutivi + 1;
      deps.log.errore('lettura_fallita', e, { chain: s.chain, erroriConsecutivi: errori });
      await deps.repo.aggiornaStato({
        ...s, erroriConsecutivi: errori, ultimoErrore: messaggioErrore(e), prossimaLettura: piuMinuti(ora, attesaDopoErrori(errori)),
      }).catch((e2: unknown) => deps.log.errore('stato_non_aggiornato', e2, { chain: s.chain }));
    }
  })));

  if (deps.notificaAvvisi) {
    try {
      await deps.notificaAvvisi();
    } catch (e) {
      deps.log.errore('avvisi_non_chiamati', e);
    }
  }
  if (Object.keys(segnalazioni).length > 0) deps.log.warn('segnalazioni_decodifica', segnalazioni);
  deps.log.info('fine', { ...riepilogo, inCoda: stati.length, durataMs: orologio().getTime() - inizio.getTime() });
  return riepilogo;
}
