/**
 * Lavoro `controllo`: confronto giornaliero (giorno UTC precedente) tra gli acquisti di pack
 * indicizzati e il totale pubblicato da DefiLlama per la piattaforma, salvato in `controlli_totali`.
 *
 * L'indicizzatore legge solo i wallet seguiti, quindi di norma il suo totale è molto più basso
 * di quello dell'intera piattaforma. Per questo la modalità predefinita ("eccesso") alza l'allarme
 * solo se l'indice supera il totale DefiLlama oltre la soglia: è impossibile se la decodifica è
 * corretta. La modalità "bidirezionale" ha senso solo se si indicizzano i flussi dell'intera
 * piattaforma (da decidere in Fase 0).
 */
import { microAUsdc, PIATTAFORME, type Piattaforma } from '@holotally/core';
import type { Log } from '../log.ts';
import type { ControlloTotale, RepositoryControlli } from '../repository/tipi.ts';
import { scarica } from '../http.ts';

export const API_DEFILLAMA = 'https://api.llama.fi/summary/fees';

export interface ConfigControllo {
  /** Slug DefiLlama per piattaforma (nomi dei file in dimension-adapters/fees). */
  slug: Record<Piattaforma, string>;
  /** dailyFees = incassi lordi dei pack, confrontabili con gli acquisti. Da confermare in Fase 0. */
  tipoDato: 'dailyFees' | 'dailyRevenue';
  /** Scarto relativo oltre il quale scatta l'allarme (0,1 = 10%). */
  soglia: number;
  modalita: 'eccesso' | 'bidirezionale';
}

export const CONFIG_CONTROLLO: ConfigControllo = {
  slug: { collector_crypt: 'collector-crypt', courtyard: 'courtyard', phygitals: 'phygitals', beezie: 'beezie' },
  tipoDato: 'dailyFees',
  soglia: 0.1,
  modalita: 'eccesso',
};

export interface DipendenzeControllo {
  repo: RepositoryControlli;
  log: Log;
  fetch?: typeof fetch;
  ora?: () => Date;
  config?: ConfigControllo;
  attendi?: (ms: number) => Promise<void>;
}

interface RispostaDefillama { totalDataChart?: Array<[number, number]> }

async function totaleDefillama(slug: string, giorno: string, d: DipendenzeControllo, c: ConfigControllo): Promise<number> {
  const r = await scarica<RispostaDefillama>(`${API_DEFILLAMA}/${encodeURIComponent(slug)}?dataType=${c.tipoDato}`, {
    ...(d.fetch ? { fetch: d.fetch } : {}), ...(d.attendi ? { attendi: d.attendi } : {}),
  });
  const inizio = Date.parse(`${giorno}T00:00:00Z`) / 1000;
  const punto = (r.totalDataChart ?? []).find(([t]) => t >= inizio && t < inizio + 86_400);
  return punto && Number.isFinite(punto[1]) ? punto[1] : 0;
}

export function valutaScarto(indiceUsd: number, defillamaUsd: number, c: ConfigControllo): { scarto: number | null; allarme: boolean } {
  if (defillamaUsd <= 0) return { scarto: null, allarme: false };
  const scarto = (indiceUsd - defillamaUsd) / defillamaUsd;
  const allarme = c.modalita === 'eccesso' ? scarto > c.soglia : Math.abs(scarto) > c.soglia;
  return { scarto: Math.round(scarto * 10_000) / 10_000, allarme };
}

export async function controllaTotali(d: DipendenzeControllo): Promise<{ piattaforme: number; allarmi: number; errori: number }> {
  const c = d.config ?? CONFIG_CONTROLLO;
  const ora = (d.ora ?? (() => new Date()))();
  const giorno = new Date(ora.getTime() - 86_400_000).toISOString().slice(0, 10);
  const controlli: ControlloTotale[] = [];
  let errori = 0;
  for (const piattaforma of PIATTAFORME) {
    const totaleIndiceMicro = await d.repo.totaleAcquistiGiorno(giorno, piattaforma);
    let defillama: number | null = null;
    try {
      defillama = await totaleDefillama(c.slug[piattaforma], giorno, d, c);
    } catch (e) {
      errori++;
      d.log.errore('defillama_non_disponibile', e, { piattaforma });
    }
    const { scarto, allarme } = defillama === null ? { scarto: null, allarme: false } : valutaScarto(microAUsdc(totaleIndiceMicro), defillama, c);
    if (allarme) d.log.warn('allarme_scarto', { piattaforma, giorno, modalita: c.modalita });
    controlli.push({ giorno, piattaforma, totaleIndiceMicro, totaleDefillamaUsd: defillama, scartoQuota: scarto, allarme });
  }
  await d.repo.salvaControlli(controlli);
  const riepilogo = { piattaforme: controlli.length, allarmi: controlli.filter((x) => x.allarme).length, errori };
  d.log.info('fine', riepilogo);
  return riepilogo;
}
