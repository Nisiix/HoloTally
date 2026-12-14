/**
 * Verifica delle condizioni che richiedono lo storico del wallet (docs/FUNZIONAMENTO.md):
 * un pagamento dalla raccolta conta come buyback solo se il wallet ha anche comprato pack sulla
 * stessa piattaforma, nel lotto appena letto o nei movimenti già salvati.
 * Limite noto: un buyback scartato non viene rivalutato se l'acquisto compare più tardi.
 */
import type { Movimento, Piattaforma } from '@holotally/core';
import type { MovimentoDecodificato } from '../decodificatori/tipi.ts';

export type VerificaAcquisti = (wallet: string, piattaforma: Piattaforma) => Promise<boolean> | boolean;

export async function applicaCondizioni(
  decodificati: readonly MovimentoDecodificato[],
  haAcquistiStorici: VerificaAcquisti,
): Promise<Movimento[]> {
  const nelLotto = new Set(
    decodificati.filter((m) => m.tipo === 'acquisto_pack').map((m) => `${m.wallet}|${m.piattaforma}`),
  );
  const memoria = new Map<string, boolean>();
  const risultato: Movimento[] = [];
  for (const { condizione, ...m } of decodificati) {
    if (condizione === 'richiede_acquisti_pack') {
      const chiave = `${m.wallet}|${m.piattaforma}`;
      let ok = nelLotto.has(chiave) || memoria.get(chiave);
      if (ok === undefined) {
        ok = await haAcquistiStorici(m.wallet, m.piattaforma);
        memoria.set(chiave, ok);
      }
      if (!ok) continue;
    }
    risultato.push(m);
  }
  return risultato;
}
