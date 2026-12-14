/**
 * Registro degli indirizzi delle piattaforme (tabella `indirizzi_piattaforma`): unica fonte
 * degli indirizzi per i decodificatori. Le ricerche con `data` rispettano valido_da / valido_a
 * (date incluse, giorno UTC della transazione). Nessun indirizzo è scritto nel codice.
 */
import { normalizzaIndirizzo, type Chain, type IndirizzoPiattaforma, type Piattaforma, type RuoloIndirizzo } from '@holotally/core';

export interface FiltroRegistro {
  piattaforma?: Piattaforma;
  chain?: Chain;
  ruolo?: RuoloIndirizzo | readonly RuoloIndirizzo[];
  /** Data della transazione (ISO): se presente si escludono le voci non valide in quel giorno. */
  data?: string;
}

const chiaveVoce = (v: IndirizzoPiattaforma) => `${v.piattaforma}|${v.chain}|${v.indirizzo}|${v.ruolo}`;

export function validaIl(v: Pick<IndirizzoPiattaforma, 'validoDa' | 'validoA'>, data: string): boolean {
  const giorno = new Date(data).toISOString().slice(0, 10);
  return (v.validoDa === null || giorno >= v.validoDa) && (v.validoA === null || giorno <= v.validoA);
}

export class Registro {
  readonly #voci: IndirizzoPiattaforma[] = [];
  readonly #chiavi = new Set<string>();

  constructor(voci: readonly IndirizzoPiattaforma[]) {
    this.aggiungi(voci);
  }

  get voci(): readonly IndirizzoPiattaforma[] {
    return this.#voci;
  }

  /** Aggiunge voci nuove e restituisce solo quelle che non c'erano. */
  aggiungi(voci: readonly IndirizzoPiattaforma[]): IndirizzoPiattaforma[] {
    const nuove: IndirizzoPiattaforma[] = [];
    for (const v of voci) {
      const normale = { ...v, indirizzo: normalizzaIndirizzo(v.indirizzo) };
      const chiave = chiaveVoce(normale);
      if (this.#chiavi.has(chiave)) continue;
      this.#chiavi.add(chiave);
      this.#voci.push(normale);
      nuove.push(normale);
    }
    return nuove;
  }

  cerca(f: FiltroRegistro): IndirizzoPiattaforma[] {
    const ruoli = f.ruolo === undefined ? null : typeof f.ruolo === 'string' ? [f.ruolo] : f.ruolo;
    return this.#voci.filter(
      (v) =>
        (f.piattaforma === undefined || v.piattaforma === f.piattaforma) &&
        (f.chain === undefined || v.chain === f.chain) &&
        (ruoli === null || ruoli.includes(v.ruolo)) &&
        (f.data === undefined || validaIl(v, f.data)),
    );
  }

  /** Indirizzi distinti che corrispondono al filtro. */
  indirizzi(f: FiltroRegistro): string[] {
    return [...new Set(this.cerca(f).map((v) => v.indirizzo))];
  }

  ha(indirizzo: string, f: FiltroRegistro): boolean {
    const cercato = normalizzaIndirizzo(indirizzo);
    return this.cerca(f).some((v) => v.indirizzo === cercato);
  }

  ruoliDi(indirizzo: string, chain: Chain, data?: string): IndirizzoPiattaforma[] {
    const cercato = normalizzaIndirizzo(indirizzo);
    return this.cerca(data === undefined ? { chain } : { chain, data }).filter((v) => v.indirizzo === cercato);
  }

  piattaformeSu(chain: Chain): Piattaforma[] {
    return [...new Set(this.cerca({ chain }).map((v) => v.piattaforma))];
  }
}
