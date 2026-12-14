import { useI18n } from 'vue-i18n';

/**
 * Testi strutturati (elenchi e sezioni) dai file di traduzione, con ogni stringa risolta.
 * Serve per la Guida, le pagine legali e le domande frequenti.
 */
export function useTesti() {
  const { tm, rt } = useI18n();

  function eMessaggioCompilato(v: object): boolean {
    return 'type' in v && 'body' in v;
  }

  function risolvi(v: unknown): unknown {
    if (typeof v === 'string' || typeof v === 'function') return rt(v as Parameters<typeof rt>[0]);
    if (Array.isArray(v)) return v.map(risolvi);
    if (v && typeof v === 'object') {
      if (eMessaggioCompilato(v)) return rt(v as Parameters<typeof rt>[0]);
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, risolvi(x)]));
    }
    return v;
  }

  return function testi<T>(chiave: string): T {
    return risolvi(tm(chiave)) as T;
  };
}
