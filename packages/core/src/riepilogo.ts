/**
 * Regole di calcolo del riepilogo (docs/FUNZIONAMENTO.md):
 * speso = acquisti pack (on-chain + stimati); rientrato = buyback;
 * netto = rientrato + valore delle carte tenute − speso.
 */
import type { Movimento, Piattaforma } from './tipi.ts';
import { arrotondaCentesimi, microAEur } from './importi.ts';
import { cambioDelGiorno, type TabellaCambi } from './cambi.ts';
import { chiaveMese } from './periodi.ts';

export interface Totali {
  spesoEur: number;
  spesoStimatoEur: number;
  rientratoEur: number;
  spesoMicro: number;
  rientratoMicro: number;
  acquisti: number;
}

export interface Riepilogo extends Totali {
  valoreCarteEur: number;
  nettoEur: number;
  /** Quota della spesa che è stimata (0-1). */
  quotaStimata: number;
}

export interface RigaMensile extends Totali {
  mese: string; // AAAA-MM
}

export function totaliVuoti(): Totali {
  return { spesoEur: 0, spesoStimatoEur: 0, rientratoEur: 0, spesoMicro: 0, rientratoMicro: 0, acquisti: 0 };
}

function aggiungi(t: Totali, m: Movimento, cambi: TabellaCambi): void {
  if (m.tipo === 'acquisto_pack') {
    const eur = microAEur(m.importoMicro, cambioDelGiorno(cambi, m.data));
    t.spesoEur += eur;
    t.spesoMicro += m.importoMicro;
    t.acquisti += 1;
    if (m.stimato) t.spesoStimatoEur += eur;
  } else if (m.tipo === 'buyback') {
    t.rientratoEur += microAEur(m.importoMicro, cambioDelGiorno(cambi, m.data));
    t.rientratoMicro += m.importoMicro;
  }
}

function arrotonda(t: Totali): Totali {
  return {
    ...t,
    spesoEur: arrotondaCentesimi(t.spesoEur),
    spesoStimatoEur: arrotondaCentesimi(t.spesoStimatoEur),
    rientratoEur: arrotondaCentesimi(t.rientratoEur),
  };
}

export function calcolaTotali(movimenti: readonly Movimento[], cambi: TabellaCambi): Totali {
  const t = totaliVuoti();
  for (const m of movimenti) aggiungi(t, m, cambi);
  return arrotonda(t);
}

export function calcolaRiepilogo(
  movimenti: readonly Movimento[],
  cambi: TabellaCambi,
  valoreCarteEur: number,
): Riepilogo {
  const t = calcolaTotali(movimenti, cambi);
  return {
    ...t,
    valoreCarteEur: arrotondaCentesimi(valoreCarteEur),
    nettoEur: arrotondaCentesimi(t.rientratoEur + valoreCarteEur - t.spesoEur),
    quotaStimata: t.spesoEur > 0 ? t.spesoStimatoEur / t.spesoEur : 0,
  };
}

/** Totali per mese locale, dal più recente al più vecchio. */
export function riepilogoMensile(movimenti: readonly Movimento[], cambi: TabellaCambi): RigaMensile[] {
  const perMese = new Map<string, Totali>();
  for (const m of movimenti) {
    const chiave = chiaveMese(m.data);
    let t = perMese.get(chiave);
    if (!t) perMese.set(chiave, (t = totaliVuoti()));
    aggiungi(t, m, cambi);
  }
  return [...perMese.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([mese, t]) => ({ mese, ...arrotonda(t) }));
}

export function riepilogoPerPiattaforma(
  movimenti: readonly Movimento[],
  cambi: TabellaCambi,
): Map<Piattaforma, Totali> {
  const gruppi = new Map<Piattaforma, Movimento[]>();
  for (const m of movimenti) {
    const lista = gruppi.get(m.piattaforma) ?? [];
    lista.push(m);
    gruppi.set(m.piattaforma, lista);
  }
  return new Map([...gruppi.entries()].map(([p, lista]) => [p, calcolaTotali(lista, cambi)]));
}

/** Spesa in euro dei movimenti da un istante in poi, eventualmente per una sola piattaforma. */
export function spesaDal(
  movimenti: readonly Movimento[],
  cambi: TabellaCambi,
  dal: Date,
  piattaforma: Piattaforma | null = null,
): number {
  const filtrati = movimenti.filter(
    (m) => new Date(m.data) >= dal && (piattaforma === null || m.piattaforma === piattaforma),
  );
  return calcolaTotali(filtrati, cambi).spesoEur;
}
