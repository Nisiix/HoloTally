import { describe, expect, it } from 'vitest';
import {
  cambiRegole,
  differenzaPrezzi,
  eventoPassaggio,
  GIORNI_VALIDITA_VENDITA,
  prezzoDiRiferimento,
  REGOLE_PIANO,
  SOGLIA_DIFFERENZA_PCT,
  superaSoglia,
  type PrezzoPiattaforma,
} from '../src/index.ts';

const ORA = new Date('2026-12-14T00:00:00.000Z');
const giorniFa = (g: number) => new Date(ORA.getTime() - g * 86_400_000).toISOString();

describe('limiti di carte, pack e carte per il ritiro', () => {
  it('nel Free nessuna carta o pack seguito né carta salvata; nel Pro limiti finiti', () => {
    expect(REGOLE_PIANO.free).toMatchObject({ maxCarteSeguite: 0, maxPackSeguiti: 0, maxCarteRitiro: 0, confrontoRitiro: false });
    expect(REGOLE_PIANO.pro).toMatchObject({ maxCarteSeguite: 100, maxPackSeguiti: 50, maxCarteRitiro: 50, confrontoRitiro: true });
    expect(REGOLE_PIANO.pro.carteSeguite).toBe(true);
  });
  it('soglia della differenza di prezzo: predefinita dentro i limiti', () => {
    const { minima, massima, predefinita } = SOGLIA_DIFFERENZA_PCT;
    expect(minima).toBeLessThan(predefinita);
    expect(predefinita).toBeLessThan(massima);
  });
});

describe('prezzo di riferimento di una carta su una piattaforma', () => {
  const base = { venditaMicro: null, venditaIl: null, valoreDichiaratoMicro: null, aggiornato: giorniFa(1) };
  it('usa l\'ultima vendita on-chain se recente', () => {
    expect(prezzoDiRiferimento({ ...base, venditaMicro: 120_000_000, venditaIl: giorniFa(3), valoreDichiaratoMicro: 90_000_000 }, ORA))
      .toEqual({ micro: 120_000_000, fonte: 'vendita', il: giorniFa(3) });
  });
  it('una vendita più vecchia della validità lascia il posto al valore dichiarato', () => {
    const vecchia = { ...base, venditaMicro: 120_000_000, venditaIl: giorniFa(GIORNI_VALIDITA_VENDITA + 1), valoreDichiaratoMicro: 90_000_000 };
    expect(prezzoDiRiferimento(vecchia, ORA)).toEqual({ micro: 90_000_000, fonte: 'valore_dichiarato', il: giorniFa(1) });
  });
  it('senza vendita né valore: nessun prezzo', () => {
    expect(prezzoDiRiferimento(base, ORA)).toBeNull();
    expect(prezzoDiRiferimento({ ...base, venditaMicro: 5, venditaIl: null }, ORA)).toBeNull();
  });
});

describe('differenza di prezzo tra piattaforme', () => {
  const p = (piattaforma: PrezzoPiattaforma['piattaforma'], micro: number, il = giorniFa(1)): PrezzoPiattaforma => ({
    piattaforma, micro, fonte: 'vendita', il, cartaId: micro,
  });

  it('differenza percentuale sul prezzo più basso, una voce per piattaforma', () => {
    const d = differenzaPrezzi([p('courtyard', 127_500_000), p('collector_crypt', 100_000_000)]);
    expect(d).toMatchObject({ minimoMicro: 100_000_000, massimoMicro: 127_500_000, differenzaMicro: 27_500_000, differenzaPct: 27.5 });
    expect(d!.prezzi.map((x) => x.piattaforma)).toEqual(['collector_crypt', 'courtyard']);
  });
  it('per la stessa piattaforma vale il prezzo più recente', () => {
    const d = differenzaPrezzi([p('courtyard', 300_000_000, giorniFa(30)), p('courtyard', 110_000_000, giorniFa(2)), p('beezie', 100_000_000)]);
    expect(d).toMatchObject({ massimoMicro: 110_000_000, differenzaPct: 10 });
    expect(d!.prezzi).toHaveLength(2);
  });
  it('nessuna differenza con una sola piattaforma o con un prezzo nullo', () => {
    expect(differenzaPrezzi([p('courtyard', 1), p('courtyard', 2)])).toBeNull();
    expect(differenzaPrezzi([])).toBeNull();
    expect(differenzaPrezzi([p('courtyard', 0), p('beezie', 10)])).toBeNull();
  });
  it('arrotonda al decimo e confronta con la soglia (inclusa)', () => {
    const d = differenzaPrezzi([p('courtyard', 300_000_000), p('beezie', 360_000_000)]);
    expect(d!.differenzaPct).toBe(20);
    expect(superaSoglia(d, 20)).toBe(true);
    expect(superaSoglia(d, 21)).toBe(false);
    expect(superaSoglia(null, 5)).toBe(false);
    expect(differenzaPrezzi([p('courtyard', 3_000_000), p('beezie', 4_000_000)])!.differenzaPct).toBe(33.3);
  });
});

describe('cambi tra due versioni delle regole di un pack', () => {
  const v = { prezzoMicro: 25_000_000, quotaBuyback: 0.85, finestraBuyback: '7 giorni', distribuzione: { fasce: [{ min: 1, p: 0.5 }] } };
  it('elenca solo i campi cambiati, con valore precedente e nuovo', () => {
    expect(cambiRegole(v, { ...v, prezzoMicro: 30_000_000, quotaBuyback: 0.8 })).toEqual([
      { campo: 'prezzo', prima: 25_000_000, dopo: 30_000_000 },
      { campo: 'quota_buyback', prima: 0.85, dopo: 0.8 },
    ]);
    expect(cambiRegole(v, { ...v, finestraBuyback: '3 giorni', distribuzione: { fasce: [{ min: 1, p: 0.4 }] } })).toEqual([
      { campo: 'finestra_buyback', prima: '7 giorni', dopo: '3 giorni' },
      { campo: 'distribuzione', prima: v.distribuzione, dopo: { fasce: [{ min: 1, p: 0.4 }] } },
    ]);
  });
  it('la distribuzione si confronta per contenuto, non per ordine delle chiavi', () => {
    expect(cambiRegole({ ...v, distribuzione: { a: 1, b: [1, 2] } }, { ...v, distribuzione: { b: [1, 2], a: 1 } })).toEqual([]);
    expect(cambiRegole({ ...v, distribuzione: { b: [1, 2] } }, { ...v, distribuzione: { b: [2, 1] } })).toHaveLength(1);
  });
  it('una pagina cambiata senza cambi di prezzo, buyback o distribuzione non produce cambi', () => {
    expect(cambiRegole(v, { ...v })).toEqual([]);
  });
  it('un valore che compare o sparisce è un cambio', () => {
    expect(cambiRegole({ ...v, quotaBuyback: null }, v)).toEqual([{ campo: 'quota_buyback', prima: null, dopo: 0.85 }]);
  });
});

describe('evento di un passaggio di mano', () => {
  it('distingue vendita, rivendita alla piattaforma, ritiro e cambio di proprietario', () => {
    expect(eventoPassaggio('vendita', 10)).toBe('vendita');
    expect(eventoPassaggio('acquisto_mercato', 10)).toBe('vendita');
    expect(eventoPassaggio('acquisto_mercato', null)).toBe('cambio_proprietario');
    expect(eventoPassaggio('buyback', 10)).toBe('buyback');
    expect(eventoPassaggio('ritiro', null)).toBe('ritiro');
    expect(eventoPassaggio('trasferimento_out', null)).toBe('cambio_proprietario');
    expect(eventoPassaggio('acquisto_pack', 25_000_000)).toBe('cambio_proprietario');
  });
});
