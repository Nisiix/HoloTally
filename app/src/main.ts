import { createApp } from 'vue';
import { createWebHistory } from 'vue-router';
import '@ionic/vue/css/core.css';
import './stile/app.css';
import App from './App.vue';
import { CHIAVE_LINGUA, creaI18n, linguaIniziale } from './i18n/index.ts';
import { applicaLingua } from './composables/useLingua.ts';
import { avviaSessione } from './composables/useSessione.ts';
import { creaRouter } from './router/index.ts';
import { titoloDocumento } from './titolo.ts';

function linguaSalvata(): string | null {
  try {
    return localStorage.getItem(CHIAVE_LINGUA);
  } catch {
    return null;
  }
}

const lingua = linguaIniziale(linguaSalvata(), navigator.languages ?? [navigator.language]);
applicaLingua(lingua);
const i18n = creaI18n(lingua);
const router = creaRouter(createWebHistory(import.meta.env.BASE_URL));
router.afterEach((to) => {
  document.title = titoloDocumento(to, (k) => i18n.global.t(k));
});

// Ionic e il client di accesso si caricano a richiesta (servizi/ionic.ts, servizi/auth.ts): la landing resta leggera.
const app = createApp(App).use(i18n).use(router);

void router.isReady().then(() => {
  app.mount('#app');
  void avviaSessione();
});

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => {
      // Senza service worker l'app funziona lo stesso: niente modalità offline né notifiche push.
    });
  });
}
