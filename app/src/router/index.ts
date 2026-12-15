import { createRouter, type RouterHistory, type RouteRecordRaw } from 'vue-router';
import GuscioPubblico from '../componenti/GuscioPubblico.vue';
import PaginaLanding from '../pagine/pubbliche/PaginaLanding.vue';
import { decidiAccesso } from './guardia.ts';
import { avviaSessione, statoSessione } from '../composables/useSessione.ts';

declare module 'vue-router' {
  interface RouteMeta {
    richiedeAccesso?: boolean;
    soloOspiti?: boolean;
    /** Chiave di traduzione del titolo della pagina. */
    titolo?: string;
  }
}

export const rotte: RouteRecordRaw[] = [
  {
    path: '/',
    component: GuscioPubblico,
    children: [
      { path: '', name: 'landing', component: PaginaLanding },
      { path: 'prova', name: 'prova', component: () => import('../pagine/pubbliche/PaginaProva.vue'), meta: { titolo: 'prova.titolo' } },
      { path: 'accedi', name: 'accedi', component: () => import('../pagine/pubbliche/PaginaAccedi.vue'), meta: { titolo: 'accedi.titolo', soloOspiti: true } },
      { path: 'guida', name: 'guida', component: () => import('../pagine/pubbliche/PaginaGuida.vue'), meta: { titolo: 'guida.titolo' } },
      { path: 'privacy', name: 'privacy', component: () => import('../pagine/pubbliche/PaginaPrivacy.vue'), meta: { titolo: 'privacy.titolo' } },
      { path: 'termini', name: 'termini', component: () => import('../pagine/pubbliche/PaginaTermini.vue'), meta: { titolo: 'termini.titolo' } },
      { path: 'piani', name: 'piani', component: () => import('../pagine/pubbliche/PaginaPiani.vue'), meta: { titolo: 'piani.titolo' } },
      { path: 'certificato', name: 'certificato', component: () => import('../pagine/pubbliche/PaginaCertificato.vue'), meta: { titolo: 'certificato.titolo' } },
      { path: 'carta/:id(\\d+)', name: 'carta', component: () => import('../pagine/pubbliche/PaginaCarta.vue'), props: true },
      { path: 'regole', name: 'regole', component: () => import('../pagine/pubbliche/PaginaRegole.vue'), meta: { titolo: 'regole.titolo' } },
      { path: 'ritiro', name: 'ritiro', component: () => import('../pagine/pubbliche/PaginaRitiro.vue'), meta: { titolo: 'ritiro.titolo' } },
      { path: 'prezzi', name: 'prezzi', component: () => import('../pagine/pubbliche/PaginaPrezzi.vue'), meta: { titolo: 'prezzi.titolo' } },
      { path: ':percorso(.*)*', name: 'non-trovata', component: () => import('../pagine/pubbliche/PaginaNonTrovata.vue'), meta: { titolo: 'nonTrovata.titolo' } },
    ],
  },
  {
    path: '/app',
    component: () => import('../componenti/GuscioApp.vue'),
    meta: { richiedeAccesso: true },
    children: [
      { path: '', name: 'riepilogo', component: () => import('../pagine/app/PaginaRiepilogo.vue'), meta: { titolo: 'riepilogo.titolo' } },
      { path: 'wallet', name: 'wallet', component: () => import('../pagine/app/PaginaWallet.vue'), meta: { titolo: 'wallet.titolo' } },
      { path: 'limiti', name: 'limiti', component: () => import('../pagine/app/PaginaLimiti.vue'), meta: { titolo: 'limiti.titolo' } },
      { path: 'carte', name: 'carte', component: () => import('../pagine/app/PaginaCarte.vue'), meta: { titolo: 'carte.titolo' } },
      { path: 'seguiti', name: 'seguiti', component: () => import('../pagine/app/PaginaSeguiti.vue'), meta: { titolo: 'seguiti.titolo' } },
      { path: 'report', name: 'report', component: () => import('../pagine/app/PaginaReport.vue'), meta: { titolo: 'report.titolo' } },
      { path: 'impostazioni', name: 'impostazioni', component: () => import('../pagine/app/PaginaImpostazioni.vue'), meta: { titolo: 'impostazioni.titolo' } },
    ],
  },
];

export function creaRouter(history: RouterHistory) {
  const router = createRouter({
    history,
    routes: rotte,
    scrollBehavior(to, _from, salvata) {
      if (salvata) return salvata;
      if (to.hash) return { el: to.hash };
      return { top: 0 };
    },
  });
  router.beforeEach(async (to) => {
    if (to.meta.richiedeAccesso || to.meta.soloOspiti) await avviaSessione();
    return decidiAccesso(to, { autenticato: statoSessione().idUtente !== null });
  });
  return router;
}
