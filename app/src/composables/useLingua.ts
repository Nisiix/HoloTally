import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { CHIAVE_LINGUA, eLingua, type Lingua } from '../i18n/index.ts';

export function applicaLingua(lingua: Lingua): void {
  if (typeof document !== 'undefined') document.documentElement.lang = lingua;
}

/** Lingua corrente dell'interfaccia; la scelta resta salvata nel browser. */
export function useLingua() {
  const { locale } = useI18n({ useScope: 'global' });
  const lingua = computed<Lingua>({
    get: () => (eLingua(locale.value) ? locale.value : 'it'),
    set: (nuova) => {
      locale.value = nuova;
      try {
        localStorage.setItem(CHIAVE_LINGUA, nuova);
      } catch {
        // Archiviazione non disponibile (navigazione privata): la scelta vale per la sessione.
      }
      applicaLingua(nuova);
    },
  });
  return { lingua };
}
