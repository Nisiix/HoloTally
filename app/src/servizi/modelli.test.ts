import { describe, expect, it } from 'vitest';
import { aFasce, aLimite, aMovimento, aTabellaCambi, aTariffa } from './modelli.ts';

describe('conversione delle righe', () => {
  it('legge un movimento del database (snake_case)', () => {
    expect(
      aMovimento({ chain: 'solana', tx: 'abc', indice_evento: 2, data: '2026-12-01T00:00:00Z', wallet: 'W', piattaforma: 'phygitals', tipo: 'buyback', importo_micro: 5_000_000, token: 'USDC', stimato: false, carta_id: 9 }),
    ).toMatchObject({ indiceEvento: 2, importoMicro: 5_000_000, cartaRif: '9', tipo: 'buyback' });
  });

  it('legge un movimento della funzione anteprima (camelCase)', () => {
    expect(
      aMovimento({ chain: 'base', tx: '0x1', indiceEvento: 0, data: '2026-12-01T00:00:00Z', wallet: '0x', piattaforma: 'beezie', tipo: 'acquisto_pack', importoMicro: 1, token: 'USDC', stimato: true }),
    ).toMatchObject({ stimato: true, importoMicro: 1 });
  });

  it('scarta le righe con valori sconosciuti', () => {
    expect(aMovimento({ chain: 'bitcoin', piattaforma: 'phygitals', tipo: 'buyback', importo_micro: 1, data: '2026-12-01' })).toBeNull();
  });

  it('distribuzione: array o oggetto con fasce, altrimenti null', () => {
    expect(aFasce([{ min_usd: 0, max_usd: 10, probabilita: 1 }])).toEqual([{ minUsd: 0, maxUsd: 10, probabilita: 1 }]);
    expect(aFasce({ fasce: [{ minUsd: 5, probabilita: 1, valoreMedioUsd: 7 }] })).toEqual([{ minUsd: 5, maxUsd: null, probabilita: 1, valoreMedioUsd: 7 }]);
    expect(aFasce({ testo: 'pagina' })).toBeNull();
    expect(aFasce(null)).toBeNull();
  });

  it('numeri Postgres anche come stringhe', () => {
    expect(aLimite({ id: 'x', periodo: 'mese', importo_eur: '150.50', canale: 'push', attivo: true })).toMatchObject({ importoEur: 150.5, canale: 'push', piattaforma: null });
    expect(aTariffa({ id: 1, piattaforma: 'courtyard', spedizione_eur: '25.00', iva_quota: '0.2200', origine_ue: false, fonte: 'https://www.esempio.test/tariffe' })).toMatchObject({ spedizioneEur: 25, ivaQuota: 0.22, fonte: 'esempio.test' });
    expect(aTabellaCambi([{ giorno: '2026-12-01', eur_per_usd: '0.92' }, { giorno: '2026-12-02', eur_per_usd: 0 }])).toEqual(new Map([['2026-12-01', 0.92]]));
  });
});
