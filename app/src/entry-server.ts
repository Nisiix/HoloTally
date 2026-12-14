/**
 * Rendering lato server delle pagine pubbliche indicizzabili, usato solo dal prerender
 * al build (scripts/prerender.ts). Queste pagine non usano componenti Ionic.
 */
import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { createMemoryHistory } from 'vue-router';
import App from './App.vue';
import { creaI18n, type Lingua } from './i18n/index.ts';
import { creaRouter } from './router/index.ts';
import { titoloDocumento } from './titolo.ts';

export const PAGINE_PRERENDER = ['/', '/guida', '/privacy', '/termini', '/piani'] as const;

export interface PaginaResa {
  html: string;
  titolo: string;
  descrizione: string;
}

export async function rendi(url: string, lingua: Lingua = 'it'): Promise<PaginaResa> {
  const i18n = creaI18n(lingua);
  const router = creaRouter(createMemoryHistory(import.meta.env.BASE_URL));
  const app = createSSRApp(App).use(i18n).use(router);
  await router.push(url);
  await router.isReady();
  const html = await renderToString(app);
  const t = (k: string) => i18n.global.t(k);
  return {
    html,
    titolo: titoloDocumento(router.currentRoute.value, t),
    descrizione: t('landing.meta'),
  };
}
