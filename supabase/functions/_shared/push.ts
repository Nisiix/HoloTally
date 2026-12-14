/** Notifiche push web: interfaccia d'invio (implementata nel Worker con Web Crypto, worker/src/servizi/webpush.ts) e invio multiplo. */

export interface IscrizionePush {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** `scaduta`: il servizio push ha risposto 404 o 410, l'iscrizione va eliminata. */
export type EsitoPush = 'inviata' | 'scaduta' | 'errore';

export interface InvioPush {
  invia(iscrizione: IscrizionePush, contenuto: string): Promise<EsitoPush>;
}

/** Contenuto JSON delle notifiche, letto dal service worker dell'app. */
export interface NotificaPush {
  titolo: string;
  testo: string;
  url: string;
  tag: string;
}

export interface EsitoInvii {
  inviate: number;
  scadute: number;
  errori: number;
}

export async function inviaATutte(
  invio: InvioPush,
  iscrizioni: readonly IscrizionePush[],
  contenuto: string,
  eliminaIscrizione: (id: string) => Promise<void>,
): Promise<EsitoInvii> {
  const esito: EsitoInvii = { inviate: 0, scadute: 0, errori: 0 };
  for (const i of iscrizioni) {
    const r = await invio.invia(i, contenuto).catch((): EsitoPush => 'errore');
    if (r === 'inviata') esito.inviate++;
    else if (r === 'errore') esito.errori++;
    else {
      esito.scadute++;
      await eliminaIscrizione(i.id);
    }
  }
  return esito;
}
