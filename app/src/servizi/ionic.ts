/**
 * Componenti di Ionic usati dall'app (toast, conferme, interruttori), caricati solo quando servono
 * per non appesantire la landing. Equivale a `app.use(IonicVue, { mode: 'md' })`.
 */
import { alertController, initialize, toastController } from '@ionic/core/components';
import { defineCustomElement as definisciToast } from '@ionic/core/components/ion-toast.js';
import { defineCustomElement as definisciAlert } from '@ionic/core/components/ion-alert.js';
import { defineCustomElement as definisciToggle } from '@ionic/core/components/ion-toggle.js';

let pronto = false;

export function preparaIonic(): void {
  if (pronto || typeof document === 'undefined') return;
  pronto = true;
  const riduciMovimento = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  document.documentElement.classList.add('ion-ce');
  initialize({ mode: 'md', animated: !riduciMovimento });
  definisciToast();
  definisciAlert();
  definisciToggle();
}

export { alertController, toastController };
