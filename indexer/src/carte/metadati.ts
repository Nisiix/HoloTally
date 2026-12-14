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
