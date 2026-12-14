/**
 * Avvio dei lavori schedulati: `node src/main.ts <lavoro>` (Node 22.18+, TypeScript eseguito
 * direttamente). Lavori: indicizza, cambi, controllo, regole, carte. Codice di uscita 0 se il
 * lavoro è terminato, 1 se è fallito, 2 se il lavoro non esiste. I dati passano dall'API interna
 * del Worker Cloudflare (D1), con HOLOTALLY_API_URL e INDICIZZATORE_TOKEN.
 */
import { resolve } from 'node:path';
import { caricaConfig, type Config } from './config.ts';
import { creaLog, type Log } from './log.ts';
import { RepositoryHttp } from './repository/http.ts';
import type { RepositoryIndicizzatore } from './repository/tipi.ts';
import { ClientSolana } from './rpc/solana.ts';
import { ClientEvm } from './rpc/evm.ts';
import { indicizza } from './lavori/indicizza.ts';
import { aggiornaCambi } from './lavori/cambi.ts';
import { controllaTotali } from './lavori/controllo.ts';
import { leggiRegole } from './lavori/regole.ts';
import { aggiornaCarte } from './lavori/carte.ts';
import { chiamaAvvisi } from './lavori/avvisi.ts';

interface Contesto {
  config: Config;
  repo: RepositoryIndicizzatore;
  log: Log;
}

function clienti(config: Config) {
  return {
    ...(config.rpc.solana ? { solana: new ClientSolana({ url: config.rpc.solana }) } : {}),
    ...(config.rpc.polygon ? { polygon: new ClientEvm({ url: config.rpc.polygon }) } : {}),
    ...(config.rpc.base ? { base: new ClientEvm({ url: config.rpc.base }) } : {}),
  };
}

export const LAVORI: Record<string, (c: Contesto) => Promise<unknown>> = {
  indicizza: ({ config, repo, log }) =>
    indicizza({ repo, log, clienti: clienti(config), notificaAvvisi: () => chiamaAvvisi(config) }),
  cambi: ({ repo, log }) => aggiornaCambi({ repo, log }),
  controllo: ({ repo, log }) => controllaTotali({ repo, log }),
  regole: ({ repo, log }) => leggiRegole({ repo, log }),
  carte: ({ config, repo, log }) => aggiornaCarte({ repo, log, clienti: clienti(config) }),
};

export interface OpzioniAvvio {
  env?: Record<string, string | undefined>;
  scrivi?: (riga: string) => void;
}

export async function eseguiLavoro(nome: string | undefined, o: OpzioniAvvio = {}): Promise<number> {
  const lavoro = nome ? LAVORI[nome] : undefined;
  const log = creaLog(nome ?? 'nessuno', o.scrivi ? { scrivi: o.scrivi } : {});
  if (!lavoro) {
    log.warn('lavoro_sconosciuto', { disponibili: Object.keys(LAVORI).join(', ') });
    return 2;
  }
  const inizio = Date.now();
  try {
    const config = caricaConfig(o.env ?? process.env);
    for (const avviso of config.avvisi) log.warn('configurazione', { avviso });
    await lavoro({ config, repo: new RepositoryHttp({ apiUrl: config.apiUrl, token: config.token }), log });
    log.info('lavoro_completato', { durataMs: Date.now() - inizio });
    return 0;
  } catch (e) {
    log.errore('lavoro_fallito', e, { durataMs: Date.now() - inizio });
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  process.exitCode = await eseguiLavoro(process.argv[2]);
}
