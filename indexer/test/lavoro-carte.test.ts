import { describe, expect, it } from 'vitest';
import {
  datiDaAssetDas, datiDaMetadatiCourtyard, LIMITI_CARTA, leggiImpronta, riduciDatiCarta, riduciMetadati, valoreInMicro,
} from '../src/carte/metadati.ts';
import { aggiornaCarte } from '../src/lavori/carte.ts';
import { RepositoryMemoria } from '../src/repository/memoria.ts';
import { ClientEvm } from '../src/rpc/evm.ts';
import { ClientSolana } from '../src/rpc/solana.ts';
import { codificaUint256, selettore } from '../src/rpc/abi.ts';
import { creaLog } from '../src/log.ts';
import { fintoNodo, senzaAttesa } from './aiuti.ts';

const IMPRONTA = 'Graded Pokemon TCG | PSA 87654321 | 1999 Pokemon Base Set Charizard Holo #4 | PSA 9';

describe('metadati delle carte', () => {
  it('legge l\'impronta Courtyard: grader, certificato, carta e voto', () => {
    expect(leggiImpronta(IMPRONTA)).toEqual({
      grader: 'PSA', certificato: '87654321', carta: '1999 Pokemon Base Set Charizard Holo #4', voto: '9',
    });
    expect(leggiImpronta('Carta senza impronta')).toBeNull();
  });

  it('trova l\'impronta nel nome, nella descrizione o negli attributi', () => {
    expect(datiDaMetadatiCourtyard({ name: 'Charizard', attributes: [{ trait_type: 'Proof of Integrity', value: IMPRONTA }] }))
      .toMatchObject({ grader: 'PSA', voto: '9', certificato: '87654321', nome: '1999 Pokemon Base Set Charizard Holo #4' });
    expect(datiDaMetadatiCourtyard({ name: 'Senza dati' })).toMatchObject({ nome: 'Senza dati', grader: null, certificato: null });
  });

  it('legge gli attributi DAS di Solana (grader, voto, valore assicurato)', () => {
    const d = datiDaAssetDas({
      id: 'Mint',
      content: { metadata: { name: 'Pikachu PSA 10', attributes: [
        { trait_type: 'Grading Company', value: 'PSA' }, { trait_type: 'The Grade', value: '10' },
        { trait_type: 'Grade', value: 'GEM MT 10' }, { trait_type: 'Insured Value', value: '$1,234.50' },
        { trait_type: 'Grading ID', value: '11112222' },
      ] } },
    });
    expect(d).toMatchObject({ nome: 'Pikachu PSA 10', grader: 'PSA', voto: 'GEM MT 10', valoreDichiaratoMicro: 1_234_500_000, certificato: '11112222' });
  });

  it('converte i valori dichiarati in micro-USDC', () => {
    expect(valoreInMicro('$1,000')).toBe(1_000_000_000);
    expect(valoreInMicro(12.5)).toBe(12_500_000);
    expect(valoreInMicro('n/d')).toBeNull();
  });
});

describe('riduzione dei dati delle carte ai limiti del Worker', () => {
  const lunghezza = (v: unknown) => JSON.stringify(v).length;
  const attributiEnormi = Array.from({ length: 400 }, (_, i) => ({ trait_type: `Tratto ${i}`, value: 'x'.repeat(1000) }));

  it('metadati DAS oltre 20.000 caratteri: restano fonte e i primi attributi accorciati, sotto il limite', () => {
    const m = { fonte: 'das', attributi: attributiEnormi, immagine: { uri: 'https://x.test/'.repeat(5000) } };
    expect(lunghezza(m)).toBeGreaterThan(LIMITI_CARTA.metadati);
    const r = riduciMetadati(m);
    expect(lunghezza(r)).toBeLessThanOrEqual(LIMITI_CARTA.metadati);
    expect(r.fonte).toBe('das');
    expect(r).not.toHaveProperty('immagine');
    const attributi = r.attributi as Array<{ trait_type: string; value: string }>;
    expect(attributi.length).toBeGreaterThan(0);
    expect(attributi[0]).toEqual({ trait_type: 'Tratto 0', value: 'x'.repeat(200) });
  });

  it('tiene lo slug del pack letto dall\'app e scarta valori annidati', () => {
    expect(riduciMetadati({ fonte: 'tokenURI', pack_slug: 'base-set', packSlug: 'base-set', annidato: { a: 1 }, impronta: true }))
      .toEqual({ fonte: 'tokenURI', pack_slug: 'base-set', packSlug: 'base-set', impronta: true });
    expect(riduciMetadati({ fonte: 'das', attributi: [{ trait_type: 'Grade', value: { x: 1 } }, 7, { value: 'senza tipo' }] }))
      .toEqual({ fonte: 'das', attributi: [] });
  });

  it('metadati senza chiavi utili non diventano {} (la carta risulterebbe mai letta)', () => {
    expect(riduciMetadati({ altro: 1 })).toEqual({ fonte: 'sconosciuta' });
  });

  it('testi troncati ai limiti del Worker, vuoti come null, valore fuori scala scartato', () => {
    const d = riduciDatiCarta({
      nome: 'N'.repeat(400), grader: '  ', voto: 'V'.repeat(60), certificato: ' 123 ', valoreDichiaratoMicro: Number.MAX_SAFE_INTEGER * 2,
      metadati: { fonte: 'das' },
    });
    expect(d).toEqual({ nome: 'N'.repeat(300), grader: null, voto: 'V'.repeat(50), certificato: '123', valoreDichiaratoMicro: null, metadati: { fonte: 'das' } });
  });
});

describe('lavoro carte', () => {
  const ORA = new Date('2026-12-14T04:00:00Z');

  it('aggiorna carte Courtyard (tokenURI) e Solana (DAS); segna come non supportate le altre', async () => {
    const repo = new RepositoryMemoria();
    const contratto = '0x' + '1'.repeat(40);
    await repo.salvaMovimenti([
      { chain: 'polygon', tx: '0xa', indiceEvento: 0, data: ORA.toISOString(), wallet: '0xw', piattaforma: 'courtyard', tipo: 'acquisto_pack', importoMicro: 1, token: 'USDC', stimato: false, cartaRif: `${contratto}:7`, controparte: '0xm' },
      { chain: 'solana', tx: 's', indiceEvento: 0, data: ORA.toISOString(), wallet: 'W', piattaforma: 'collector_crypt', tipo: 'trasferimento_in', importoMicro: 0, token: 'USDC', stimato: false, cartaRif: 'MintSolana', controparte: 'T' },
      { chain: 'base', tx: '0xb', indiceEvento: 0, data: ORA.toISOString(), wallet: '0xw', piattaforma: 'collector_crypt', tipo: 'buyback', importoMicro: 1, token: 'USDC', stimato: false, cartaRif: `${contratto}:1`, controparte: '0xg' },
    ]);
    const json = Buffer.from(JSON.stringify({ name: IMPRONTA })).toString('base64');
    const uri = `data:application/json;base64,${json}`;
    const polygon = fintoNodo((_m, p) => {
      expect((p[0] as { data: string }).data).toBe(selettore('tokenURI(uint256)') + codificaUint256(7n));
      const hex = Buffer.from(uri).toString('hex');
      return '0x' + codificaUint256(32n) + codificaUint256(BigInt(uri.length)) + hex.padEnd(Math.ceil(hex.length / 64) * 64, '0');
    });
    const solana = fintoNodo(() => ({ id: 'MintSolana', content: { metadata: { name: 'Carta', attributes: [{ trait_type: 'Insured Value', value: '50' }] } } }));
    const r = await aggiornaCarte({
      repo, log: creaLog('carte', { scrivi: () => {} }), ora: () => ORA,
      clienti: {
        polygon: new ClientEvm({ url: 'https://p.test', fetch: polygon.fetch, attendi: senzaAttesa }),
        solana: new ClientSolana({ url: 'https://s.test', fetch: solana.fetch, attendi: senzaAttesa }),
      },
    });
    expect(r).toEqual({ aggiornate: 2, nonSupportate: 1, errori: 0 });
    expect(repo.carte.find((c) => c.chain === 'polygon')!.dati).toMatchObject({ grader: 'PSA', certificato: '87654321', voto: '9' });
    expect(repo.carte.find((c) => c.chain === 'solana')!.dati).toMatchObject({ valoreDichiaratoMicro: 50_000_000 });
    // Una sola scrittura a lotti per tutte le carte dell'esecuzione.
    expect(repo.chiamate.aggiornaCarte).toBe(1);
    // Nella stessa giornata non c'è altro da aggiornare.
    expect(await repo.carteDaAggiornare(10, new Date(ORA.getTime() - 30 * 86_400_000))).toEqual([]);
  });

  it('se il provider Solana non offre DAS lo segnala una volta e lascia le carte da rileggere', async () => {
    const repo = new RepositoryMemoria();
    for (const mint of ['M1', 'M2']) {
      await repo.salvaMovimenti([{ chain: 'solana', tx: mint, indiceEvento: 0, data: ORA.toISOString(), wallet: 'W', piattaforma: 'collector_crypt', tipo: 'trasferimento_in', importoMicro: 0, token: 'USDC', stimato: false, cartaRif: mint }]);
    }
    const solana = fintoNodo(() => { throw { rpcErrore: { code: -32601, message: 'Method not found' } }; });
    const righe: Array<Record<string, unknown>> = [];
    const r = await aggiornaCarte({
      repo, log: creaLog('carte', { scrivi: (x) => righe.push(JSON.parse(x)) }), ora: () => ORA,
      clienti: { solana: new ClientSolana({ url: 'https://s.test', fetch: solana.fetch, attendi: senzaAttesa }) },
    });
    expect(solana.richieste).toHaveLength(1);
    expect(r.aggiornate).toBe(0);
    expect(righe.filter((x) => x.evento === 'das_non_disponibile')).toHaveLength(1);
    expect(repo.carte.every((c) => c.dati === null)).toBe(true);
  });

  it('un asset DAS con metadati enormi viene salvato ridotto invece di fallire a ogni esecuzione', async () => {
    const repo = new RepositoryMemoria();
    await repo.salvaMovimenti([{ chain: 'solana', tx: 'g', indiceEvento: 0, data: ORA.toISOString(), wallet: 'W', piattaforma: 'collector_crypt', tipo: 'trasferimento_in', importoMicro: 0, token: 'USDC', stimato: false, cartaRif: 'MintGrande' }]);
    const attributes = Array.from({ length: 300 }, (_, i) => ({ trait_type: `Tratto ${i}`, value: 'y'.repeat(500) }));
    const solana = fintoNodo(() => ({ id: 'MintGrande', content: { metadata: { name: '', attributes } } }));
    const r = await aggiornaCarte({
      repo, log: creaLog('carte', { scrivi: () => {} }), ora: () => ORA,
      clienti: { solana: new ClientSolana({ url: 'https://s.test', fetch: solana.fetch, attendi: senzaAttesa }) },
    });
    expect(r).toEqual({ aggiornate: 1, nonSupportate: 0, errori: 0 });
    const dati = repo.carte[0]!.dati!;
    expect(dati.nome).toBeNull();
    expect(JSON.stringify(dati.metadati).length).toBeLessThanOrEqual(LIMITI_CARTA.metadati);
  });

  it('se la scrittura a lotti fallisce le carte contano come errori e restano da aggiornare', async () => {
    const repo = new RepositoryMemoria();
    await repo.salvaMovimenti([{ chain: 'base', tx: '0xb', indiceEvento: 0, data: ORA.toISOString(), wallet: '0xw', piattaforma: 'collector_crypt', tipo: 'buyback', importoMicro: 1, token: 'USDC', stimato: false, cartaRif: `0x${'1'.repeat(40)}:1` }]);
    repo.aggiornaCarte = async () => { throw new Error('HTTP 503'); };
    const righe: Array<Record<string, unknown>> = [];
    const r = await aggiornaCarte({ repo, log: creaLog('carte', { scrivi: (x) => righe.push(JSON.parse(x)) }), ora: () => ORA, clienti: {} });
    expect(r).toEqual({ aggiornate: 0, nonSupportate: 0, errori: 1 });
    expect(righe.some((x) => x.evento === 'carte_non_salvate')).toBe(true);
    expect(repo.carte[0]!.dati).toBeNull();
  });
});
