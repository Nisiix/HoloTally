/**
 * Regole dei piani Free e Pro (docs/FUNZIONAMENTO.md).
 * La tutela di base (riepilogo, un limite mensile e il suo avviso) resta sempre nel Free.
 */
import type { PeriodoLimite, Piano } from './tipi.ts';

export interface RegolePiano {
  maxWallet: number;
  maxLimiti: number;
  periodiLimite: readonly PeriodoLimite[];
  limitiPerPiattaforma: boolean;
  /** Mesi di storico nel riepilogo; null = completo. */
  storicoMesi: number | null;
  aggiornamentoMinuti: number;
  exportCsv: boolean;
  reportFiscale: boolean;
  carteSeguite: boolean;
  /** Carte seguite al massimo (avvisi su passaggi, vendite e differenze di prezzo). 0 = funzione non inclusa. */
  maxCarteSeguite: number;
  /** Pack seguiti al massimo (avvisi sulle nuove versioni delle regole). */
  maxPackSeguiti: number;
  /** Carte salvate per il calcolatore del costo di ritiro. */
  maxCarteRitiro: number;
  /** Confronto del costo di ritiro tra piattaforme. */
  confrontoRitiro: boolean;
}

export const REGOLE_PIANO: Readonly<Record<Piano, RegolePiano>> = {
  free: {
    maxWallet: 2,
    maxLimiti: 1,
    periodiLimite: ['mese'],
    limitiPerPiattaforma: false,
    storicoMesi: 12,
    aggiornamentoMinuti: 60,
    exportCsv: false,
    reportFiscale: false,
    carteSeguite: false,
    maxCarteSeguite: 0,
    maxPackSeguiti: 0,
    maxCarteRitiro: 0,
    confrontoRitiro: false,
  },
  pro: {
    maxWallet: 20,
    maxLimiti: 50,
    periodiLimite: ['giorno', 'settimana', 'mese'],
    limitiPerPiattaforma: true,
    storicoMesi: null,
    aggiornamentoMinuti: 5,
    exportCsv: true,
    reportFiscale: true,
    carteSeguite: true,
    // Stessi numeri dei trigger di worker/migrations/0004_seguiti_e_ritiro.sql.
    maxCarteSeguite: 100,
    maxPackSeguiti: 50,
    maxCarteRitiro: 50,
    confrontoRitiro: true,
  },
};

export const PREZZI_PRO = { mensileEur: 2.99, annualeEur: 24.99, giorniProva: 14 } as const;

export interface StatoAbbonamento {
  stato: string | null; // stato Stripe: active, trialing, past_due, canceled…
  scadenza: string | null;
  provaFino: string | null;
}

/**
 * Piano effettivo in un istante. `proAttivo` = false finché il Pro non è lanciato (fine Fase 2).
 * `proForzato` = account di test del manutentore con l'interruttore "Pro di prova" acceso
 * (tabella `account_test` di D1): Pro indipendentemente da `proAttivo` e dall'abbonamento.
 * Stessa regola della vista `piano_utenti` (worker/migrations/0005_account_test.sql).
 */
export function pianoEffettivo(a: StatoAbbonamento | null, ora: Date, proAttivo: boolean, proForzato = false): Piano {
  if (proForzato) return 'pro';
  if (!proAttivo || !a) return 'free';
  if (a.provaFino && new Date(a.provaFino) > ora) return 'pro';
  const valido = a.stato === 'active' || a.stato === 'trialing';
  if (valido && (a.scadenza === null || new Date(a.scadenza) > ora)) return 'pro';
  return 'free';
}

/** Risparmio percentuale dell'annuale rispetto a 12 mensilità, arrotondato. */
export function risparmioAnnuale(): number {
  return Math.round((1 - PREZZI_PRO.annualeEur / (PREZZI_PRO.mensileEur * 12)) * 100);
}
