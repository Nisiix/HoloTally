/**
 * Lavoro `cambi`: cambio euro per 1 dollaro, giornaliero, dai dati BCE tramite l'API pubblica
 * Frankfurter (senza chiave). Primo avvio o buchi: serie storica; altrimenti ultimo valore.
 * Upsert su `cambi_eur.giorno`: rieseguire non duplica. I fine settimana non hanno valore BCE:
 * il calcolo usa l'ultimo giorno precedente (cambioDelGiorno in @holotally/core).
 */
import type { Log } from '../log.ts';
import type { CambioGiorno, RepositoryCambi } from '../repository/tipi.ts';
import { scarica } from '../http.ts';

export const API_FRANKFURTER = 'https://api.frankfurter.dev/v1';
const FONTE = 'BCE via Frankfurter';

export interface DipendenzeCambi {
  repo: RepositoryCambi;
  log: Log;
  fetch?: typeof fetch;
  ora?: () => Date;
  /** Primo giorno da recuperare se la tabella è vuota. */
  inizioStorico?: string;
  attendi?: (ms: number) => Promise<void>;
}

interface RispostaUltimo { date: string; rates: { EUR?: number } }
interface RispostaSerie { rates: Record<string, { EUR?: number }> }

const giornoDopo = (giorno: string) => new Date(Date.parse(`${giorno}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

function valida(giorno: string, valore: unknown): CambioGiorno {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(giorno) || typeof valore !== 'number' || !(valore > 0.1 && valore < 10)) {
    throw new RangeError('Cambio non valido nella risposta di Frankfurter');
  }
  return { giorno, eurPerUsd: Math.round(valore * 1e6) / 1e6, fonte: FONTE };
}

export async function aggiornaCambi(d: DipendenzeCambi): Promise<{ salvati: number }> {
  const oggi = (d.ora ?? (() => new Date()))().toISOString().slice(0, 10);
  const ultimo = await d.repo.ultimoGiornoCambio();
  const ieri = new Date(Date.parse(`${oggi}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const opzioni = { ...(d.fetch ? { fetch: d.fetch } : {}), ...(d.attendi ? { attendi: d.attendi } : {}) };
  let cambi: CambioGiorno[];
  if (ultimo !== null && ultimo >= ieri) {
    const r = await scarica<RispostaUltimo>(`${API_FRANKFURTER}/latest?base=USD&symbols=EUR`, opzioni);
    cambi = [valida(r.date, r.rates?.EUR)];
  } else {
    const da = ultimo === null ? (d.inizioStorico ?? '2024-01-01') : giornoDopo(ultimo);
    const r = await scarica<RispostaSerie>(`${API_FRANKFURTER}/${da}..${oggi}?base=USD&symbols=EUR`, opzioni);
    cambi = Object.entries(r.rates ?? {}).map(([giorno, v]) => valida(giorno, v?.EUR));
  }
  await d.repo.salvaCambi(cambi);
  d.log.info('cambi_salvati', { giorni: cambi.length });
  return { salvati: cambi.length };
}
