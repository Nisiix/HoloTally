/**
 * Estrazione dei dati delle carte dai metadati.
 * - Courtyard: l'impronta "Graded Pokemon TCG | PSA <numero> | <carta> | PSA <voto>" (protetta
 *   dalla Proof of Integrity) dà grader, certificato, nome della carta e voto.
 * - Solana (Collector Crypt e altre): attributi DAS. I nomi degli attributi sono una stima
 *   (grader, voto, "Insured Value", certificato) da confermare in Fase 0 su asset reali.
 */
import { usdcAMicro } from '@holotally/core';
import type { AssetDas } from '../rpc/tipi-solana.ts';
import type { DatiCarta } from '../repository/tipi.ts';

export interface Impronta {
  grader: string;
  certificato: string;
  carta: string;
  voto: string;
}

const IMPRONTA = /^\s*[^|]*?\|\s*(PSA|CGC|BGS|SGC|BECKETT)\s+([A-Za-z0-9-]+)\s*\|\s*(.+?)\s*\|\s*\1\s+(.+?)\s*$/i;

export function leggiImpronta(testo: string): Impronta | null {
  const m = IMPRONTA.exec(testo);
  if (!m) return null;
  return { grader: m[1]!.toUpperCase(), certificato: m[2]!, carta: m[3]!, voto: m[4]! };
}

export function valoreInMicro(valore: unknown): number | null {
  if (typeof valore === 'number') return Number.isFinite(valore) && valore >= 0 ? usdcAMicro(valore) : null;
  if (typeof valore !== 'string') return null;
  const m = /^\s*\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s*(USD|USDC)?\s*$/i.exec(valore);
  return m ? usdcAMicro(Number(`${m[1]!.replace(/,/g, '')}${m[2] ?? ''}`)) : null;
}

interface MetadatiJson {
  name?: unknown;
  description?: unknown;
  attributes?: Array<{ trait_type?: unknown; value?: unknown }>;
}

function testiDi(m: MetadatiJson): string[] {
  const testi = [m.name, m.description, ...(m.attributes ?? []).map((a) => a?.value)];
  return testi.filter((t): t is string => typeof t === 'string');
}

export function datiDaMetadatiCourtyard(json: MetadatiJson): DatiCarta {
  const impronta = testiDi(json).map(leggiImpronta).find((i) => i !== null) ?? null;
  const nome = typeof json.name === 'string' ? json.name : null;
  return {
    nome: impronta?.carta ?? nome,
    grader: impronta?.grader ?? null,
    voto: impronta?.voto ?? null,
    certificato: impronta?.certificato ?? null,
    valoreDichiaratoMicro: null,
    metadati: { fonte: 'tokenURI', ...(nome ? { nome } : {}), ...(impronta ? { impronta: true } : {}) },
  };
}

function attributo(asset: AssetDas, re: RegExp): unknown {
  return asset.content?.metadata?.attributes?.find((a) => typeof a.trait_type === 'string' && re.test(a.trait_type))?.value;
}

const comeTesto = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : null);

export function datiDaAssetDas(asset: AssetDas): DatiCarta {
  const nome = asset.content?.metadata?.name ?? null;
  const impronta = nome ? leggiImpronta(nome) : null;
  return {
    nome: impronta?.carta ?? nome,
    grader: comeTesto(attributo(asset, /^(grader|grading company|grading service)$/i)) ?? impronta?.grader ?? null,
    voto: comeTesto(attributo(asset, /^grade$/i)) ?? impronta?.voto ?? null,
    certificato: comeTesto(attributo(asset, /^(cert(ificate)?( number| no\.?| #)?|grading id|serial)$/i)) ?? impronta?.certificato ?? null,
    valoreDichiaratoMicro: valoreInMicro(attributo(asset, /^insured value$/i)),
    metadati: { fonte: 'das', attributi: asset.content?.metadata?.attributes ?? [] },
  };
}

/**
 * Limiti del Worker sui dati di una carta (`voceCarta` in worker/src/rotte/indicizzatore.ts): oltre questi
 * la scrittura sarebbe rifiutata con 400 a ogni esecuzione, per sempre.
 */
export const LIMITI_CARTA = { nome: 300, grader: 50, voto: 50, certificato: 50, metadati: 20_000 } as const;

/**
 * Chiavi di `metadati` che si salvano. L'app legge solo `pack_slug`/`packSlug` (app/src/servizi/modelli.ts);
 * `fonte` serve al Worker per sapere che la carta è stata letta (metadati diversi da `{}`); `nome`,
 * `impronta` e `attributi` (ridotti) restano per le verifiche della Fase 0 sugli asset reali.
 */
const CHIAVI_METADATI = ['fonte', 'pack_slug', 'packSlug', 'nome', 'impronta', 'attributi'] as const;
const MAX_TESTO_METADATI = 300;
const MAX_ATTRIBUTI = 50;
const MAX_TRAIT = 100;
const MAX_VALORE_ATTRIBUTO = 200;

const lunghezzaJson = (v: unknown) => JSON.stringify(v).length;

function tronca(v: string, max: number): string {
  return v.length > max ? v.slice(0, max) : v;
}

/** Testo per il Worker: spazi tolti, vuoto = null, troncato al limite del campo. */
function testoCarta(v: string | null, max: number): string | null {
  const t = v?.trim() ?? '';
  return t ? tronca(t, max) : null;
}

function valoreMetadato(v: unknown): unknown {
  if (typeof v === 'string') return tronca(v, MAX_TESTO_METADATI);
  if (typeof v === 'number' || typeof v === 'boolean' || v === null) return v;
  return undefined; // oggetti annidati: non servono all'app
}

function attributiRidotti(v: unknown): Array<{ trait_type: string; value: string | number | boolean }> | undefined {
  if (!Array.isArray(v)) return undefined;
  const voci: Array<{ trait_type: string; value: string | number | boolean }> = [];
  for (const a of v) {
    if (voci.length >= MAX_ATTRIBUTI) break;
    if (!a || typeof a !== 'object') continue;
    const { trait_type: tipo, value } = a as { trait_type?: unknown; value?: unknown };
    if (typeof tipo !== 'string') continue;
    if (typeof value === 'string') voci.push({ trait_type: tronca(tipo, MAX_TRAIT), value: tronca(value, MAX_VALORE_ATTRIBUTO) });
    else if (typeof value === 'number' || typeof value === 'boolean') voci.push({ trait_type: tronca(tipo, MAX_TRAIT), value });
  }
  return voci;
}

/** Riduce `metadati` alle chiavi utili e sotto il limite del Worker, togliendo per ultimi `fonte` e lo slug del pack. */
export function riduciMetadati(metadati: Record<string, unknown>): Record<string, unknown> {
  const ridotti: Record<string, unknown> = {};
  for (const chiave of CHIAVI_METADATI) {
    if (!(chiave in metadati)) continue;
    const v = chiave === 'attributi' ? attributiRidotti(metadati[chiave]) : valoreMetadato(metadati[chiave]);
    if (v !== undefined) ridotti[chiave] = v;
  }
  const attributi = ridotti.attributi as unknown[] | undefined;
  while (attributi && attributi.length > 0 && lunghezzaJson(ridotti) > LIMITI_CARTA.metadati) attributi.pop();
  for (const chiave of ['attributi', 'impronta', 'nome'] as const) {
    if (lunghezzaJson(ridotti) <= LIMITI_CARTA.metadati) break;
    delete ridotti[chiave];
  }
  if (Object.keys(ridotti).length === 0) ridotti.fonte = 'sconosciuta'; // `{}` vorrebbe dire "mai letta"
  return ridotti;
}

/** Dati di una carta entro i limiti del Worker: testi troncati, valore fuori scala scartato, metadati ridotti. */
export function riduciDatiCarta(d: DatiCarta): DatiCarta {
  const valore = d.valoreDichiaratoMicro;
  return {
    nome: testoCarta(d.nome, LIMITI_CARTA.nome),
    grader: testoCarta(d.grader, LIMITI_CARTA.grader),
    voto: testoCarta(d.voto, LIMITI_CARTA.voto),
    certificato: testoCarta(d.certificato, LIMITI_CARTA.certificato),
    valoreDichiaratoMicro: valore !== null && Number.isSafeInteger(valore) && valore >= 0 ? valore : null,
    metadati: riduciMetadati(d.metadati),
  };
}
