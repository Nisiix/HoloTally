import { describe, expect, it } from 'vitest';
import { confrontaRitiro, costoRitiro, type TariffaPiattaforma } from '../src/index.ts';

const extraUe: TariffaPiattaforma = {
  spedizioneEur: 20, commissioniEur: 5, sdoganamentoEur: 10, dazioQuota: 0, ivaQuota: 0.22, origineUe: false,
  validoDal: '2026-12-01', fonte: 'pagina pubblica',
};
const ue: TariffaPiattaforma = { ...extraUe, origineUe: true, spedizioneEur: 12, validoDal: '2026-11-01', fonte: 'altra pagina' };

describe('confronto del costo di ritiro tra piattaforme (F4, Pro)', () => {
  it('una voce per piattaforma, in ordine fisso, con il costo calcolato da costoRitiro', () => {
    const voci = confrontaRitiro(100, { courtyard: extraUe, collector_crypt: ue });
    expect(voci.map((v) => v.piattaforma)).toEqual(['collector_crypt', 'courtyard', 'phygitals', 'beezie']);
    expect(voci[0]).toEqual({ piattaforma: 'collector_crypt', stato: 'disponibile', tariffa: { validoDal: '2026-11-01', fonte: 'altra pagina' }, costo: costoRitiro(100, ue) });
    expect(voci[1]).toMatchObject({ stato: 'disponibile', costo: { ivaEur: 26.4, totaleEur: 61.4 } });
  });
  it('senza tariffa la piattaforma è "tariffa non disponibile", senza numeri', () => {
    const voci = confrontaRitiro(100, {});
    expect(voci).toEqual([
      { piattaforma: 'collector_crypt', stato: 'tariffa_non_disponibile' },
      { piattaforma: 'courtyard', stato: 'tariffa_non_disponibile' },
      { piattaforma: 'phygitals', stato: 'tariffa_non_disponibile' },
      { piattaforma: 'beezie', stato: 'tariffa_non_disponibile' },
    ]);
  });
  it('rifiuta un valore negativo', () => {
    expect(() => confrontaRitiro(-1, { courtyard: extraUe })).toThrow(RangeError);
  });
});
