/** Limita il numero di operazioni asincrone contemporanee (semaforo semplice). */
export class Limitatore {
  readonly #massimo: number;
  #attive = 0;
  readonly #coda: Array<() => void> = [];

  constructor(massimo: number) {
    if (!Number.isInteger(massimo) || massimo < 1) throw new RangeError('Concorrenza non valida');
    this.#massimo = massimo;
  }

  async esegui<T>(operazione: () => Promise<T>): Promise<T> {
    if (this.#attive >= this.#massimo) {
      await new Promise<void>((risolvi) => this.#coda.push(risolvi));
    }
    this.#attive++;
    try {
      return await operazione();
    } finally {
      this.#attive--;
      this.#coda.shift()?.();
    }
  }
}
