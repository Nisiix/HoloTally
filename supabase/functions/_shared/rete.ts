/** Chiamate esterne con timeout: un servizio che non risponde non blocca la funzione. */

export const TIMEOUT_PREDEFINITO_MS = 10_000;

export function conTimeout(fetchBase: typeof fetch, ms = TIMEOUT_PREDEFINITO_MS): typeof fetch {
  return (input, init) => {
    const scadenza = AbortSignal.timeout(ms);
    const signal = init?.signal ? AbortSignal.any([init.signal, scadenza]) : scadenza;
    return fetchBase(input, { ...init, signal });
  };
}
