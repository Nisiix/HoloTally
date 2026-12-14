import { describe, expect, it } from 'vitest';
import type { IndirizzoPiattaforma } from '@holotally/core';
import { indicizza, type DipendenzeIndicizza } from '../src/lavori/indicizza.ts';
import { RepositoryMemoria } from '../src/repository/memoria.ts';
import type { StatoIndirizzo } from '../src/repository/tipi.ts';
import { ClientSolana } from '../src/rpc/solana.ts';
import { ClientEvm } from '../src/rpc/evm.ts';
import { argomentoIndirizzo, codificaUint256, selettore } from '../src/rpc/abi.ts';
import type { LogEvm } from '../src/rpc/tipi-evm.ts';
import { creaLog } from '../src/log.ts';
import { fintoNodo, leggiFixture, logCorrispondenti, nodoSolana, senzaAttesa } from './aiuti.ts';

const A = leggiFixture<Record<string, string>>('indirizzi.json');
const ORA = new Date('2026-12-14T10:00:00Z');
const minuti = (n: number) => new Date(ORA.getTime() + n * 60_000).toISOString();

const stato = (v: Partial<StatoIndirizzo>): StatoIndirizzo => ({
  chain: 'solana', indirizzo: A.utenteSol!, ultimoCursore: null, storicoCompleto: false, ultimaLettura: null,
  prossimaLettura: '2026-12-14T09:00:00.000Z', erroriConsecutivi: 0, ultimoErrore: null, ...v,
});

function nodoPolygon(testa: number) {
  const log = leggiFixture<LogEvm[]>('evm/courtyard-polygon.json');
  return fintoNodo((metodo, p) => {
    if (metodo === 'eth_blockNumber') return `0x${testa.toString(16)}`;
    if (metodo === 'eth_getLogs') return logCorrispondenti(log, p[0]);
    if (metodo === 'eth_call') {
      // Il registro elenca gli stessi minter e operatori già noti.
      const dati = (p[0] as { data: string }).data;
      const membro = dati === selettore('listMinterRoleMembers()') ? A.cyMinter! : A.cyOperatore!;
      return '0x' + codificaUint256(32n) + codificaUint256(1n) + argomentoIndirizzo(membro);
    }
    throw new Error(metodo);
  });
}

function prepara(o: { solana?: typeof fetch; polygon?: typeof fetch; avvisi?: () => Promise<void> } = {}) {
  const repo = new RepositoryMemoria();
  repo.registro = leggiFixture<IndirizzoPiattaforma[]>('registro.json');
  const righe: Array<Record<string, unknown>> = [];
  const testo: string[] = [];
  const chiamateAvvisi: number[] = [];
  const deps: DipendenzeIndicizza = {
    repo,
    clienti: {
      ...(o.solana ? { solana: new ClientSolana({ url: 'https://sol.test/chiave', fetch: o.solana, attendi: senzaAttesa, tentativi: 2 }) } : {}),
      ...(o.polygon ? { polygon: new ClientEvm({ url: 'https://polygon.test', fetch: o.polygon, attendi: senzaAttesa, passoLog: 10_000_000 }) } : {}),
    },
    log: creaLog('indicizza', { scrivi: (r) => { testo.push(r); righe.push(JSON.parse(r)); } }),
    ora: () => ORA,
    notificaAvvisi: o.avvisi ?? (async () => { chiamateAvvisi.push(1); }),
  };
  return { repo, deps, righe, testo, chiamateAvvisi };
}

describe('lavoro indicizza', () => {
  it('legge gli indirizzi in scadenza, scrive i movimenti e pianifica la prossima lettura col piano Free', async () => {
    const { repo, deps, chiamateAvvisi, testo } = prepara({ solana: nodoSolana().fetch });
    repo.stati = [stato({})];
    repo.seguaci = [{ chain: 'solana', indirizzo: A.utenteSol!, piano: 'free' }];
    const r = await indicizza(deps);
    expect(r).toMatchObject({ letti: 1, errori: 0, movimenti: 5 });
    expect(repo.movimenti.map((m) => m.tipo).sort()).toEqual(['acquisto_pack', 'acquisto_pack', 'buyback', 'buyback', 'trasferimento_in']);
    expect(repo.stati[0]).toMatchObject({ storicoCompleto: true, erroriConsecutivi: 0, ultimaLettura: ORA.toISOString(), prossimaLettura: minuti(60) });
    expect(repo.stati[0]!.ultimoCursore).toContain(A.ataUtenteUsdc);
    expect(chiamateAvvisi).toHaveLength(1);
    expect(testo.join('\n')).not.toContain(A.utenteSol);
  });

  it('col piano Pro la prossima lettura è dopo 5 minuti; la seconda lettura non duplica', async () => {
    const { repo, deps } = prepara({ solana: nodoSolana().fetch });
    repo.stati = [stato({})];
    repo.seguaci = [{ chain: 'solana', indirizzo: A.utenteSol!, piano: 'free' }, { chain: 'solana', indirizzo: A.utenteSol!, piano: 'pro' }];
    await indicizza(deps);
    expect(repo.stati[0]!.prossimaLettura).toBe(minuti(5));
    repo.stati[0]!.prossimaLettura = ORA.toISOString();
    const secondo = await indicizza(deps);
    expect(secondo.movimenti).toBe(0);
    expect(repo.movimenti).toHaveLength(5);
  });

  it('non legge gli indirizzi non ancora in scadenza né le chain senza nodo', async () => {
    const { repo, deps } = prepara({ solana: nodoSolana().fetch });
    repo.stati = [stato({ prossimaLettura: minuti(1) }), stato({ chain: 'base', indirizzo: A.utenteEvm! })];
    const r = await indicizza(deps);
    expect(r.letti).toBe(0);
  });

  it('conta gli errori consecutivi con attesa crescente e registra l\'errore senza dati sensibili', async () => {
    const guasto = fintoNodo(() => { throw { http: 503 }; });
    const { repo, deps, righe, testo } = prepara({ solana: guasto.fetch });
    repo.stati = [stato({})];
    await indicizza(deps);
    expect(repo.stati[0]).toMatchObject({ erroriConsecutivi: 1, prossimaLettura: minuti(5) });
    expect(repo.stati[0]!.ultimoErrore).not.toContain('chiave');
    repo.stati[0]!.prossimaLettura = ORA.toISOString();
    await indicizza(deps);
    expect(repo.stati[0]).toMatchObject({ erroriConsecutivi: 2, prossimaLettura: minuti(10) });
    expect(righe.some((r) => r.livello === 'error')).toBe(true);
    expect(testo.join('\n')).not.toContain(A.utenteSol);
  });

  it('EVM: legge fino alla testa meno le conferme e salva il blocco come cursore', async () => {
    const testa = 65_001_000;
    const { repo, deps, righe } = prepara({ polygon: nodoPolygon(testa).fetch });
    repo.stati = [stato({ chain: 'polygon', indirizzo: A.utenteEvm!, ultimoCursore: '64999999' })];
    const r = await indicizza(deps);
    expect(r.movimenti).toBe(6);
    // Il pagamento con carta senza prezzo del pack noto è segnalato, non taciuto.
    expect(righe.find((x) => x.evento === 'segnalazioni_decodifica')).toMatchObject({ stima_carta_non_disponibile: 1 });
    expect(repo.stati[0]).toMatchObject({ ultimoCursore: String(testa - 64), storicoCompleto: true, prossimaLettura: minuti(24 * 60) });
  });

  it('l\'errore della chiamata agli avvisi è registrato ma non fa fallire il lavoro', async () => {
    const { repo, deps, righe } = prepara({ solana: nodoSolana().fetch, avvisi: async () => { throw new Error('HTTP 500'); } });
    repo.stati = [stato({})];
    await expect(indicizza(deps)).resolves.toMatchObject({ letti: 1 });
    expect(righe.some((r) => r.evento === 'avvisi_non_chiamati')).toBe(true);
  });
});

describe('lavoro indicizza · scritture a lotti (limite di richieste del Worker)', () => {
  const altri = Array.from({ length: 9 }, (_, i) => `AltroWallet${i}`);

  it('dieci indirizzi: una sola scrittura degli stati e una sola richiesta dei piani', async () => {
    const { repo, deps } = prepara({ solana: nodoSolana().fetch });
    repo.stati = [stato({}), ...altri.map((indirizzo) => stato({ indirizzo }))];
    repo.seguaci = [
      { chain: 'solana', indirizzo: A.utenteSol!, piano: 'pro' },
      { chain: 'solana', indirizzo: altri[0]!, piano: 'free' },
    ];
    const r = await indicizza(deps);
    expect(r).toMatchObject({ letti: 10, errori: 0 });
    expect(repo.chiamate).toEqual({ aggiornaStati: 1, pianiMigliori: 1, aggiornaCarte: 0 });
    const prossima = (indirizzo: string) => repo.stati.find((x) => x.indirizzo === indirizzo)!.prossimaLettura;
    expect(prossima(A.utenteSol!)).toBe(minuti(5));
    expect(prossima(altri[0]!)).toBe(minuti(60));
    expect(prossima(altri[1]!)).toBe(minuti(24 * 60));
  });

  it('letture riuscite e fallite finiscono nella stessa scrittura degli stati', async () => {
    const { repo, deps } = prepara({ solana: nodoSolana().fetch });
    repo.stati = [stato({}), stato({ chain: 'polygon', indirizzo: A.utenteEvm! })];
    deps.clienti.polygon = new ClientEvm({ url: 'https://polygon.test', fetch: fintoNodo(() => { throw { http: 400 }; }).fetch, attendi: senzaAttesa });
    const r = await indicizza(deps);
    expect(r).toMatchObject({ letti: 1, errori: 1 });
    expect(repo.chiamate.aggiornaStati).toBe(1);
    expect(repo.stati.find((x) => x.chain === 'polygon')).toMatchObject({ erroriConsecutivi: 1, prossimaLettura: minuti(5) });
  });

  it('se i piani non si leggono la prossima lettura usa l\'intervallo più breve, senza far aspettare gli utenti Pro', async () => {
    const { repo, deps, righe } = prepara({ solana: nodoSolana().fetch });
    repo.stati = [stato({})];
    repo.pianiMigliori = async () => { throw new Error('HTTP 500'); };
    await expect(indicizza(deps)).resolves.toMatchObject({ letti: 1 });
    expect(repo.stati[0]).toMatchObject({ storicoCompleto: true, prossimaLettura: minuti(5) });
    expect(righe.some((x) => x.evento === 'piani_non_letti')).toBe(true);
  });

  it('se gli stati non si scrivono i movimenti restano salvati, gli avvisi partono e il lavoro fallisce', async () => {
    const { repo, deps, righe, chiamateAvvisi } = prepara({ solana: nodoSolana().fetch });
    repo.stati = [stato({})];
    repo.aggiornaStati = async () => { throw new Error('HTTP 503'); };
    await expect(indicizza(deps)).rejects.toThrow('HTTP 503');
    expect(repo.movimenti).toHaveLength(5);
    expect(repo.stati[0]!.prossimaLettura).toBe('2026-12-14T09:00:00.000Z'); // resta in scadenza: si rilegge senza duplicare
    expect(chiamateAvvisi).toHaveLength(1);
    expect(righe.some((x) => x.evento === 'stati_non_aggiornati')).toBe(true);
  });

  it('nessuna scrittura degli stati se non c\'è niente in scadenza', async () => {
    const { repo, deps } = prepara({ solana: nodoSolana().fetch });
    await indicizza(deps);
    expect(repo.chiamate).toEqual({ aggiornaStati: 0, pianiMigliori: 0, aggiornaCarte: 0 });
  });
});

describe('lavoro indicizza · Base con scoperta delle claw machine', () => {
  function nodoBase(testa: number, scopertaGuasta = false) {
    const log = [...leggiFixture<LogEvm[]>('evm/beezie-base.json'), ...leggiFixture<LogEvm[]>('evm/beezie-factory.json')];
    return fintoNodo((metodo, p) => {
      if (metodo === 'eth_blockNumber') return `0x${testa.toString(16)}`;
      if (metodo === 'eth_getLogs') {
        if (scopertaGuasta && (p[0] as { address: string[] }).address.includes(A.bzFactory!)) throw { http: 400 };
        return logCorrispondenti(log, p[0]);
      }
      if (metodo === 'eth_getBlockByNumber') return { timestamp: '0x6930f000' };
      throw new Error(metodo);
    });
  }

  it('salva le claw machine scoperte e non legge oltre il blocco coperto dalla scoperta', async () => {
    const { repo, deps } = prepara();
    deps.clienti.base = new ClientEvm({ url: 'https://base.test', fetch: nodoBase(41_000_200).fetch, attendi: senzaAttesa, passoLog: 100_000_000 });
    await repo.scriviImpostazione('indicizzatore_scoperta_claw_beezie', { blocco: 40_000_000 });
    repo.stati = [stato({ chain: 'base', indirizzo: A.utenteEvm!, ultimoCursore: '40999999' })];
    const r = await indicizza(deps);
    expect(repo.registro.some((v) => v.ruolo === 'distributore' && v.fonte.includes('ClawMachineCreated'))).toBe(true);
    expect(r.movimenti).toBe(1);
    expect(repo.stati[0]!.ultimoCursore).toBe(String(41_000_200 - 20));
  });

  it('se la scoperta fallisce, Base non avanza oltre l\'ultimo blocco coperto e lo storico resta incompleto', async () => {
    const { repo, deps, righe } = prepara();
    deps.clienti.base = new ClientEvm({ url: 'https://base.test', fetch: nodoBase(41_000_200, true).fetch, attendi: senzaAttesa, passoLog: 100_000_000 });
    await repo.scriviImpostazione('indicizzatore_scoperta_claw_beezie', { blocco: 41_000_050 });
    repo.stati = [stato({ chain: 'base', indirizzo: A.utenteEvm!, ultimoCursore: '40999999' })];
    await indicizza(deps);
    expect(repo.stati[0]).toMatchObject({ ultimoCursore: '41000050', storicoCompleto: false });
    expect(righe.some((x) => x.evento === 'scoperta_claw_fallita')).toBe(true);
  });
});
