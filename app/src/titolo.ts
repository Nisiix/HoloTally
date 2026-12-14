import type { RouteLocationNormalized } from 'vue-router';

type Traduci = (chiave: string) => string;

/** Titolo del documento per una rotta: "Guida – HoloTally", o solo il nome sulla landing. */
export function titoloDocumento(rotta: Pick<RouteLocationNormalized, 'meta'>, t: Traduci): string {
  const chiave = rotta.meta.titolo;
  return chiave ? `${t(chiave)} – HoloTally` : `HoloTally – ${t('landing.hero.titolo')}`;
}
