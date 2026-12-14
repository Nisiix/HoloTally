import { inizioPeriodo, spesaDal, valutaLimite, type Limite, type Movimento, type StatoLimite } from '@holotally/core';

export interface LimiteValutato {
  limite: Limite;
  stato: StatoLimite;
}

/** Spesa del periodo corrente e stato di ogni limite, con le funzioni di @holotally/core. */
export function valutaLimiti(
  limiti: readonly Limite[],
  movimenti: readonly Movimento[],
  cambi: ReadonlyMap<string, number>,
  ora: Date,
): LimiteValutato[] {
  return limiti.map((limite) => {
    const dal = inizioPeriodo(limite.periodo, ora);
    const speso = movimenti.length > 0 ? spesaDal(movimenti, cambi, dal, limite.piattaforma) : 0;
    return { limite, stato: valutaLimite(limite, speso, ora) };
  });
}

/** Chiave di traduzione del nome di un limite. */
export function chiaveNomeLimite(l: Pick<Limite, 'periodo'>): string {
  return { mese: 'limite.nomeMese', settimana: 'limite.nomeSettimana', giorno: 'limite.nomeGiorno' }[l.periodo];
}
