import { createI18n } from 'vue-i18n';
import it from './it.json';
import en from './en.json';

export const LINGUE = ['it', 'en'] as const;
export type Lingua = (typeof LINGUE)[number];
export const CHIAVE_LINGUA = 'ht-lingua';

export function eLingua(v: unknown): v is Lingua {
  return v === 'it' || v === 'en';
}

/** Lingua iniziale: la scelta salvata, altrimenti quella del browser (italiano o inglese). */
export function linguaIniziale(salvata: string | null, lingueBrowser: readonly string[]): Lingua {
  if (eLingua(salvata)) return salvata;
  for (const l of lingueBrowser) {
    const base = l.toLowerCase().slice(0, 2);
    if (eLingua(base)) return base;
  }
  return 'it';
}

export function creaI18n(lingua: Lingua) {
  return createI18n({
    legacy: false,
    locale: lingua,
    fallbackLocale: 'it',
    messages: { it, en },
    missingWarn: false,
    fallbackWarn: false,
  });
}

export type I18nApp = ReturnType<typeof creaI18n>;
