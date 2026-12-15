import type { Piattaforma } from '@holotally/core';
import type { RegolaPack } from '../servizi/modelli.ts';

export type CampoRegola = 'prezzo' | 'quotaBuyback' | 'finestraBuyback' | 'distribuzione';

export interface PackConVersioni {
  chiave: string;
  piattaforma: Piattaforma;
  packSlug: string;
  nome: string;
  /** Dalla più recente alla più vecchia. */
  versioni: RegolaPack[];
}

/** Raggruppa le versioni per pack, ordinate per piattaforma e nome: nessuna classifica. */
export function raggruppaRegole(regole: readonly RegolaPack[]): PackConVersioni[] {
  const gruppi = new Map<string, PackConVersioni>();
  for (const r of regole) {
    const chiave = `${r.piattaforma}:${r.packSlug}`;
    let g = gruppi.get(chiave);
    if (!g) gruppi.set(chiave, (g = { chiave, piattaforma: r.piattaforma, packSlug: r.packSlug, nome: r.nome, versioni: [] }));
    g.versioni.push(r);
  }
  for (const g of gruppi.values()) {
    g.versioni.sort((a, b) => (a.lettoIl < b.lettoIl ? 1 : -1));
    g.nome = g.versioni[0]?.nome ?? g.nome;
  }
  return [...gruppi.values()].sort(
    (a, b) => a.piattaforma.localeCompare(b.piattaforma) || a.nome.localeCompare(b.nome),
  );
}

/** Campi principali cambiati tra due versioni delle regole di un pack. */
export function differenzeRegole(nuova: RegolaPack, vecchia: RegolaPack): CampoRegola[] {
  const diverse: CampoRegola[] = [];
  if (nuova.prezzoMicro !== vecchia.prezzoMicro) diverse.push('prezzo');
  if (nuova.quotaBuyback !== vecchia.quotaBuyback) diverse.push('quotaBuyback');
  if (nuova.finestraBuyback !== vecchia.finestraBuyback) diverse.push('finestraBuyback');
  if (JSON.stringify(nuova.fasce) !== JSON.stringify(vecchia.fasce)) diverse.push('distribuzione');
  return diverse;
}
