import { afterEach, vi } from 'vitest';
import { impostaClientAuthPerTest } from '../servizi/auth.ts';

// jsdom non implementa matchMedia: per i test il sistema è in tema chiaro e senza riduzione delle animazioni.
if (!window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
}

// Nessun test parla con l'API vera: ogni fetch non simulata fallisce come una rete assente.
function senzaRete(): Promise<Response> {
  return Promise.reject(new TypeError('Failed to fetch: rete disattivata nei test'));
}
vi.stubGlobal('fetch', vi.fn(senzaRete));

afterEach(() => {
  impostaClientAuthPerTest(null);
  vi.restoreAllMocks();
  vi.stubGlobal('fetch', vi.fn(senzaRete));
});
