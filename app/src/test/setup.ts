import { afterEach, vi } from 'vitest';
import { impostaClientPerTest } from '../servizi/supabase.ts';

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

// Nessun test parla con un Supabase vero: senza un client finto i servizi risultano non configurati.
impostaClientPerTest(null);

afterEach(() => {
  impostaClientPerTest(null);
  vi.restoreAllMocks();
});
