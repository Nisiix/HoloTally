/** Valutazione dei limiti di spesa e decisione sull'invio dell'avviso. */
import type { Limite } from './tipi.ts';
import { arrotondaCentesimi } from './importi.ts';
import { inizioPeriodo } from './periodi.ts';

export interface StatoLimite {
  spesoEur: number;
  restanteEur: number;
  /** Percentuale usata, 0-100 e oltre se superato. */
  percentuale: number;
  superato: boolean;
  daAvvisare: boolean;
  inizioPeriodo: Date;
}

export function valutaLimite(limite: Limite, spesoPeriodoEur: number, ora: Date): StatoLimite {
  const inizio = inizioPeriodo(limite.periodo, ora);
  const superato = limite.importoEur > 0 ? spesoPeriodoEur >= limite.importoEur : spesoPeriodoEur > 0;
  const giaAvvisato = limite.ultimoAvviso !== null && new Date(limite.ultimoAvviso) >= inizio;
  return {
    spesoEur: arrotondaCentesimi(spesoPeriodoEur),
    restanteEur: arrotondaCentesimi(Math.max(0, limite.importoEur - spesoPeriodoEur)),
    percentuale: limite.importoEur > 0 ? Math.round((spesoPeriodoEur / limite.importoEur) * 100) : superato ? 100 : 0,
    superato,
    daAvvisare: limite.attivo && superato && !giaAvvisato,
    inizioPeriodo: inizio,
  };
}
