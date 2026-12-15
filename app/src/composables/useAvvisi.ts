import { useI18n } from 'vue-i18n';
import { messaggioErrore } from '../servizi/errori.ts';

async function ionic() {
  const modulo = await import('../servizi/ionic.ts');
  modulo.preparaIonic();
  return modulo;
}

/** Messaggi brevi (toast) e conferme delle azioni distruttive, con i componenti di Ionic. */
export function useAvvisi() {
  const { t } = useI18n();

  async function successo(messaggio: string): Promise<void> {
    const { toastController } = await ionic();
    const toast = await toastController.create({
      message: messaggio,
      duration: 3000,
      position: 'bottom',
      cssClass: 'ht-toast',
      buttons: [{ text: t('comuni.chiudi'), role: 'cancel' }],
    });
    await toast.present();
  }

  async function errore(e: unknown): Promise<void> {
    const { toastController } = await ionic();
    const { chiave, parametri } = messaggioErrore(e);
    const toast = await toastController.create({
      message: t(chiave, parametri),
      duration: 6000,
      position: 'bottom',
      cssClass: 'ht-toast ht-toast--errore',
      buttons: [{ text: t('comuni.chiudi'), role: 'cancel' }],
    });
    await toast.present();
  }

  /** Chiede conferma prima di un'azione distruttiva. Restituisce true se l'utente conferma. */
  async function conferma(titolo: string, testo: string, azione: string): Promise<boolean> {
    const { alertController } = await ionic();
    const alert = await alertController.create({
      header: titolo,
      message: testo,
      cssClass: 'ht-alert',
      buttons: [
        { text: t('comuni.annulla'), role: 'cancel' },
        { text: azione, role: 'destructive', cssClass: 'ht-alert__distruttiva' },
      ],
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    return role === 'destructive';
  }

  return { successo, errore, conferma };
}
