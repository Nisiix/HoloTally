/**
 * Lavoro `regole` (F3): legge le pagine pubbliche dei pack elencate in `sorgenti_regole` con
 * `attiva = true` (si attivano solo dopo la verifica dei termini d'uso), rispettando robots.txt,
 * con User-Agent generico e frequenza bassa (al massimo una lettura ogni 20 ore per pagina, una
 * pagina alla volta con una pausa). Nuova riga in `regole_pack` solo se cambia l'hash SHA-256
 * della parte significativa della pagina.
 */
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import type { Log } from '../log.ts';
import type { RepositoryRegole } from '../repository/tipi.ts';
import { ErroreHttp, scarica, USER_AGENT } from '../http.ts';
import { consentitoDaRobots } from '../regole/robots.ts';
import { PARSER_PER_PIATTAFORMA, type ParserRegole } from '../regole/parser.ts';
import type { Piattaforma } from '@holotally/core';

export interface DipendenzeRegole {
  repo: RepositoryRegole;
  log: Log;
  fetch?: typeof fetch;
  ora?: () => Date;
  attendi?: (ms: number) => Promise<void>;
  /** Pausa tra una pagina e l'altra. */
  pausaMs?: number;
  parser?: Record<Piattaforma, ParserRegole>;
}

export interface RiepilogoRegole {
  lette: number;
  nuoveVersioni: number;
  bloccate: number;
  errori: number;
  saltate: number;
}

const ORE_MINIME_TRA_LETTURE = 20;

export const hashTesto = (testo: string): string => bytesToHex(sha256(utf8ToBytes(testo)));

export async function leggiRegole(d: DipendenzeRegole): Promise<RiepilogoRegole> {
  const ora = (d.ora ?? (() => new Date()))();
  const attendi = d.attendi ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const rete = { ...(d.fetch ? { fetch: d.fetch } : {}), attendi, formato: 'testo' as const, tentativi: 2 };
  const parser = d.parser ?? PARSER_PER_PIATTAFORMA;
  const robots = new Map<string, string | null>();
  const r: RiepilogoRegole = { lette: 0, nuoveVersioni: 0, bloccate: 0, errori: 0, saltate: 0 };
  let prima = true;

  for (const s of await d.repo.sorgentiAttive()) {
    if (s.ultimaLettura && ora.getTime() - Date.parse(s.ultimaLettura) < ORE_MINIME_TRA_LETTURE * 3_600_000) {
      r.saltate++;
      continue;
    }
    try {
      const url = new URL(s.url);
      if (url.protocol !== 'https:') throw new RangeError('Solo pagine https');
      if (!robots.has(url.origin)) {
        try {
          robots.set(url.origin, await scarica<string>(`${url.origin}/robots.txt`, rete));
        } catch (e) {
          // 404: nessuna restrizione. Altri errori: per prudenza non si legge nulla da quell'origine.
          robots.set(url.origin, e instanceof ErroreHttp && e.stato === 404 ? '' : null);
        }
      }
      const regoleRobot = robots.get(url.origin);
      if (regoleRobot === null || !consentitoDaRobots(regoleRobot ?? '', USER_AGENT, url.pathname + url.search)) {
        r.bloccate++;
        d.log.warn('pagina_non_consentita', { piattaforma: s.piattaforma, pack: s.packSlug });
        continue;
      }
      if (!prima) await attendi(d.pausaMs ?? 10_000);
      prima = false;
      const estratta = parser[s.piattaforma].estrai(await scarica<string>(s.url, rete));
      const hash = hashTesto(estratta.parteSignificativa);
      if ((await d.repo.ultimoHash(s.piattaforma, s.packSlug)) !== hash) {
        await d.repo.inserisciRegola({
          piattaforma: s.piattaforma, packSlug: s.packSlug, nome: estratta.nome ?? s.packSlug, urlFonte: s.url,
          lettoIl: ora.toISOString(), prezzoMicro: estratta.prezzoMicro, hash,
        });
        r.nuoveVersioni++;
      }
      await d.repo.segnaLettura(s.url, ora);
      r.lette++;
    } catch (e) {
      r.errori++;
      d.log.errore('lettura_regole_fallita', e, { piattaforma: s.piattaforma, pack: s.packSlug });
    }
  }
  d.log.info('fine', { ...r });
  return r;
}
