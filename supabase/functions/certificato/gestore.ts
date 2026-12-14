/**
 * GET certificato?grader=PSA&numero=… (o POST { grader, numero }) → { certificato, carte }
 * Senza accesso, 5 richieste all'ora per IP.
 * Carte indicizzate con quel certificato più i dettagli dalla PSA Public API, con cache
 * (il piano gratuito di PSA consente 100 chiamate al giorno).
 */
import type { Piattaforma } from '@holotally/core';
import type { ConfigCors } from '../_shared/cors.ts';
import { ErroreApi, gestisci } from '../_shared/http.ts';
import { limitaAnonimo, type ContatoreRichieste } from '../_shared/limite-richieste.ts';
import type { Log } from '../_shared/log.ts';
import { leggiCorpoJson } from '../_shared/validazione.ts';

export const MAX_CERTIFICATI_ORA = 5;
export const DURATA_CACHE_TROVATO_MS = 30 * 24 * 3600 * 1000;
export const DURATA_CACHE_ASSENTE_MS = 24 * 3600 * 1000;
const URL_PSA = 'https://api.psacard.com/publicapi/cert/GetByCertNumber/';

export interface Certificato {
  grader: 'PSA';
  numero: string;
  anno: string | null;
  marca: string | null;
  categoria: string | null;
  numeroCarta: string | null;
  soggetto: string | null;
  varieta: string | null;
  voto: string | null;
  descrizioneVoto: string | null;
  popolazione: number | null;
  popolazioneSuperiore: number | null;
}

export interface CartaCertificato {
  id: number;
  piattaforma: Piattaforma;
  nome: string | null;
  voto: string | null;
}

export interface VoceCachePsa {
  certificato: Certificato | null;
  lettoIl: string;
}

/** Tabella cache_psa: anche le risposte "non trovato" (certificato null). */
export interface CachePsa {
  leggi(numero: string): Promise<VoceCachePsa | null>;
  salva(numero: string, certificato: Certificato | null, lettoIl: string): Promise<void>;
}

export interface DipendenzeCertificato {
  cors: ConfigCors;
  log: Log;
  contatore: ContatoreRichieste;
  sale: string | undefined;
  psaToken: string | undefined;
  fetch: typeof fetch;
  carteDaCertificato: (grader: 'PSA', numero: string) => Promise<CartaCertificato[]>;
  cache: CachePsa;
  ora?: () => Date;
}

const testo = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : typeof v === 'number' ? String(v) : null);
const numero = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Normalizza la risposta di PSA; null se il certificato non esiste. */
export function certificatoDaPsa(dati: unknown, numeroRichiesto: string): Certificato | null {
  const c = (dati as { PSACert?: Record<string, unknown> } | null)?.PSACert;
  if (!c || typeof c !== 'object' || !testo(c.CertNumber)) return null;
  return {
    grader: 'PSA',
    numero: testo(c.CertNumber) ?? numeroRichiesto,
    anno: testo(c.Year),
    marca: testo(c.Brand),
    categoria: testo(c.Category),
    numeroCarta: testo(c.CardNumber),
    soggetto: testo(c.Subject),
    varieta: testo(c.Variety),
    voto: testo(c.CardGrade),
    descrizioneVoto: testo(c.GradeDescription),
    popolazione: numero(c.TotalPopulation),
    popolazioneSuperiore: numero(c.PopulationHigher),
  };
}

function controlla(graderGrezzo: unknown, numeroGrezzo: unknown): { grader: 'PSA'; numero: string } {
  const grader = typeof graderGrezzo === 'string' ? graderGrezzo.trim().toUpperCase() : null;
  const n = typeof numeroGrezzo === 'string' ? numeroGrezzo.trim() : '';
  if (grader !== 'PSA') throw new ErroreApi('input_non_valido', 'Grader non supportato: per ora solo PSA.');
  if (!/^\d{5,12}$/.test(n)) throw new ErroreApi('input_non_valido', 'Il numero di certificato ha da 5 a 12 cifre.');
  return { grader, numero: n };
}

/** GET con i parametri nella query, oppure POST con { grader, numero } nel corpo. */
async function parametri(req: Request): Promise<{ grader: 'PSA'; numero: string }> {
  if (req.method === 'POST') {
    const corpo = await leggiCorpoJson(req, 1_000);
    return controlla(corpo.grader, corpo.numero);
  }
  const url = new URL(req.url);
  return controlla(url.searchParams.get('grader'), url.searchParams.get('numero'));
}

export function creaGestoreCertificato(d: DipendenzeCertificato) {
  const ora = d.ora ?? (() => new Date());

  async function daCache(n: string, adesso: Date): Promise<VoceCachePsa | null> {
    try {
      const voce = await d.cache.leggi(n);
      if (!voce) return null;
      const durata = voce.certificato ? DURATA_CACHE_TROVATO_MS : DURATA_CACHE_ASSENTE_MS;
      return adesso.getTime() - new Date(voce.lettoIl).getTime() < durata ? voce : null;
    } catch {
      d.log.avviso('cache_psa_non_disponibile');
      return null;
    }
  }

  /** undefined = PSA non disponibile (non si salva in cache); null = certificato inesistente. */
  async function daPsa(n: string): Promise<Certificato | null | undefined> {
    if (!d.psaToken) return undefined;
    try {
      const r = await d.fetch(URL_PSA + n, { headers: { Authorization: `bearer ${d.psaToken}`, Accept: 'application/json' } });
      if (r.status === 404) {
        await r.body?.cancel();
        return null;
      }
      if (!r.ok) {
        await r.body?.cancel();
        d.log.avviso('psa_errore', { stato: r.status });
        return undefined;
      }
      return certificatoDaPsa(await r.json(), n);
    } catch (e) {
      d.log.avviso('psa_non_raggiungibile', { tipo: e instanceof Error ? e.name : typeof e });
      return undefined;
    }
  }

  return gestisci({ metodi: ['GET', 'POST'], cors: d.cors, log: d.log }, async (req) => {
    const { grader, numero: n } = await parametri(req);
    await limitaAnonimo(req, { contatore: d.contatore, sale: d.sale, prefisso: 'certificato', massimo: MAX_CERTIFICATI_ORA, finestraSecondi: 3600 });
    const adesso = ora();
    const [carte, inCache] = await Promise.all([d.carteDaCertificato(grader, n), daCache(n, adesso)]);
    if (inCache) return { certificato: inCache.certificato, carte };

    const letto = await daPsa(n);
    if (letto !== undefined) {
      await d.cache.salva(n, letto, adesso.toISOString()).catch(() => d.log.avviso('cache_psa_non_salvata'));
    }
    return { certificato: letto ?? null, carte };
  });
}
