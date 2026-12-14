import { describe, expect, it } from 'vitest';
import type { IndirizzoPiattaforma } from '@holotally/core';
import { Registro } from '../src/registro.ts';
import { ClientEvm } from '../src/rpc/evm.ts';
import { argomentoIndirizzo, codificaUint256, selettore } from '../src/rpc/abi.ts';
import { scopriClawMachine, scopriCourtyard } from '../src/scoperta.ts';
import type { LogEvm } from '../src/rpc/tipi-evm.ts';
import { fintoNodo, leggiFixture, senzaAttesa } from './aiuti.ts';

const A = leggiFixture<Record<string, string>>('indirizzi.json');
const ora = new Date('2026-12-14T08:00:00Z');
const array = (...indirizzi: string[]) =>
  '0x' + codificaUint256(32n) + codificaUint256(BigInt(indirizzi.length)) + indirizzi.map(argomentoIndirizzo).join('');

describe('scoperta degli indirizzi', () => {
  it('Courtyard: minter e operatori dal registro ERC-721, solo quelli nuovi e con fonte esplicita', async () => {
    const nuovoMinter = '0x' + 'c'.repeat(40);
    const nodo = fintoNodo((_m, p) => {
      const { to, data } = p[0] as { to: string; data: string };
      expect(to).toBe(A.cyRegistro);
      if (data === selettore('listMinterRoleMembers()')) return array(A.cyMinter!, nuovoMinter);
      if (data === selettore('listTrustedOperatorRoleMembers()')) return array(A.cyOperatore!);
      throw new Error('inatteso');
    });
    const client = new ClientEvm({ url: 'https://polygon.test', fetch: nodo.fetch, attendi: senzaAttesa });
    const registro = new Registro(leggiFixture<IndirizzoPiattaforma[]>('registro.json'));
    const nuove = await scopriCourtyard(client, registro, ora);
    expect(nuove).toEqual([{
      piattaforma: 'courtyard', chain: 'polygon', indirizzo: nuovoMinter, ruolo: 'minter', validoDa: null, validoA: null,
      fonte: 'listMinterRoleMembers() sul registro Courtyard, letto il 2026-12-14',
    }]);
    expect(registro.ha(nuovoMinter, { chain: 'polygon', ruolo: 'minter' })).toBe(true);
  });

  it('Beezie: claw machine dagli eventi ClawMachineCreated della factory', async () => {
    const log = leggiFixture<LogEvm[]>('evm/beezie-factory.json');
    const nodo = fintoNodo((metodo, p) => {
      expect(metodo).toBe('eth_getLogs');
      expect((p[0] as { address: string[] }).address).toEqual([A.bzFactory]);
      return log;
    });
    const client = new ClientEvm({ url: 'https://base.test', fetch: nodo.fetch, attendi: senzaAttesa, passoLog: 10_000_000 });
    const registro = new Registro(leggiFixture<IndirizzoPiattaforma[]>('registro.json'));
    const nuove = await scopriClawMachine(client, registro, 40_451_500, 40_460_000);
    expect(nuove).toHaveLength(1);
    expect(nuove[0]).toMatchObject({ piattaforma: 'beezie', chain: 'base', ruolo: 'distributore' });
    expect(nuove[0]!.fonte).toContain('ClawMachineCreated');
    expect(await scopriClawMachine(client, registro, 40_451_500, 40_460_000)).toEqual([]);
  });

  it('senza indirizzi di partenza nel registro non fa chiamate', async () => {
    const nodo = fintoNodo(() => { throw new Error('nessuna chiamata attesa'); });
    const client = new ClientEvm({ url: 'https://x.test', fetch: nodo.fetch, attendi: senzaAttesa });
    await expect(scopriCourtyard(client, new Registro([]), ora)).resolves.toEqual([]);
    await expect(scopriClawMachine(client, new Registro([]), 0, 10)).resolves.toEqual([]);
  });
});
