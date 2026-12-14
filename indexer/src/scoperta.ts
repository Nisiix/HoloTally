/**
 * Scoperta di indirizzi derivati da quelli del registro, salvati poi nel registro con fonte esplicita:
 * - Courtyard: minter e operatori del marketplace con listMinterRoleMembers() e
 *   listTrustedOperatorRoleMembers() sul contratto con ruolo `registro`.
 * - Beezie (Base): claw machine dagli eventi ClawMachineCreated della `factory`, ruolo `distributore`.
 */
import type { IndirizzoPiattaforma, RuoloIndirizzo } from '@holotally/core';
import type { Registro } from './registro.ts';
import type { ClientEvm } from './rpc/evm.ts';
import { indirizzoDaTopic } from './rpc/abi.ts';
import { EVENTI } from './decodificatori/evm-comune.ts';

const FUNZIONI_COURTYARD: Array<[string, RuoloIndirizzo]> = [
  ['listMinterRoleMembers', 'minter'],
  ['listTrustedOperatorRoleMembers', 'operatore'],
];

export async function scopriCourtyard(client: ClientEvm, registro: Registro, ora: Date): Promise<IndirizzoPiattaforma[]> {
  const giorno = ora.toISOString().slice(0, 10);
  const trovate: IndirizzoPiattaforma[] = [];
  for (const contratto of registro.indirizzi({ piattaforma: 'courtyard', chain: 'polygon', ruolo: 'registro' })) {
    for (const [funzione, ruolo] of FUNZIONI_COURTYARD) {
      for (const indirizzo of await client.membriRuolo(contratto, funzione)) {
        trovate.push({
          piattaforma: 'courtyard', chain: 'polygon', indirizzo, ruolo, validoDa: null, validoA: null,
          fonte: `${funzione}() sul registro Courtyard, letto il ${giorno}`,
        });
      }
    }
  }
  return registro.aggiungi(trovate);
}

export async function scopriClawMachine(client: ClientEvm, registro: Registro, daBlocco: number, aBlocco: number): Promise<IndirizzoPiattaforma[]> {
  const factory = registro.indirizzi({ piattaforma: 'beezie', chain: 'base', ruolo: 'factory' });
  if (factory.length === 0 || aBlocco < daBlocco) return [];
  const log = await client.log({ indirizzi: factory, topics: [EVENTI.clawMachineCreated] }, daBlocco, aBlocco);
  const trovate = log
    .filter((l) => l.topics[0] === EVENTI.clawMachineCreated && l.topics[1])
    .map((l): IndirizzoPiattaforma => ({
      piattaforma: 'beezie', chain: 'base', indirizzo: indirizzoDaTopic(l.topics[1]!), ruolo: 'distributore',
      validoDa: null, validoA: null, fonte: `ClawMachineCreated sulla factory Beezie, blocco ${Number(l.blockNumber)}`,
    }));
  return registro.aggiungi(trovate);
}
