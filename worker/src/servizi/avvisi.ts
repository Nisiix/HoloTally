/**
 * Avvisi dei limiti di spesa a lotti piccoli: ogni esecuzione (Cron Trigger ogni 15 minuti o
 * chiamata dell'indicizzatore) valuta al massimo LOTTO_AVVISI limiti, per restare nei 10 ms di CPU
 * e nelle 50 richieste esterne del piano gratuito. La logica è quella del gestore `avvisi`.
 */
import { inizioPeriodo } from '@holotally/core';
import { creaGestoreAvvisi, type LimiteAttivo, type RepoAvvisi } from '../../../supabase/functions/avvisi/gestore.ts';
import type { Log } from '../../../supabase/functions/_shared/log.ts';
import { valore, type Dipendenze, type Env } from '../ambiente.ts';
import { repoAvvisi } from '../dati/repository.ts';
import { emailDa, pushDa } from './index.ts';

export const LOTTO_AVVISI = 20;
const QUARTO_DORA_MS = 15 * 60 * 1000;

export interface RiepilogoAvvisi {
  limiti: number;
  avvisati: number;
  senzaConsenso: number;
  errori: number;
}

/**
 * Sceglie i limiti da valutare: esclusi quelli già avvisati nel periodo corrente, poi una finestra
 * di LOTTO_AVVISI che ruota a ogni quarto d'ora, così con molti limiti tutti vengono valutati a turno.
 */
export function lottoDiLimiti(limiti: readonly LimiteAttivo[], ora: Date, lotto = LOTTO_AVVISI): LimiteAttivo[] {
  const candidati = limiti.filter((l) => !l.ultimoAvviso || new Date(l.ultimoAvviso) < inizioPeriodo(l.periodo, ora));
  if (candidati.length <= lotto) return candidati;
  const turno = Math.floor(ora.getTime() / QUARTO_DORA_MS);
  const inizio = (turno * lotto) % candidati.length;
  return Array.from({ length: lotto }, (_, i) => candidati[(inizio + i) % candidati.length]!);
}

export function repoAvvisiALotti(repo: RepoAvvisi, ora: () => Date, lotto = LOTTO_AVVISI): RepoAvvisi {
  return { ...repo, limitiAttivi: async () => lottoDiLimiti(await repo.limitiAttivi(), ora(), lotto) };
}

/** Esegue un giro di avvisi con il gestore delle Edge Functions (chiave di servizio interna). */
export async function eseguiAvvisi(env: Env, d: Dipendenze, log: Log): Promise<RiepilogoAvvisi> {
  const chiave = crypto.randomUUID();
  const gestore = creaGestoreAvvisi({
    cors: { appUrl: valore(env, 'APP_URL') ?? '', sviluppo: false },
    log,
    chiaveServizio: chiave,
    repo: repoAvvisiALotti(repoAvvisi(env.DB), d.ora),
    email: emailDa(env, d),
    push: await pushDa(env, d, log),
    appUrl: valore(env, 'APP_URL'),
    ora: d.ora,
  });
  const r = await gestore(new Request('https://interno/avvisi', { method: 'POST', headers: { Authorization: `Bearer ${chiave}` } }));
  if (!r.ok) throw new Error(`Avvisi non eseguiti: ${r.status}`);
  return (await r.json()) as RiepilogoAvvisi;
}
