/** POST push-prova → { inviate, scadute }: notifica di prova a tutte le iscrizioni push dell'utente. */
import type { Lingua } from '@holotally/core';
import { urlApp } from '../_shared/url-app.ts';
import { utenteRichiesto, type VerificaToken } from '../_shared/auth.ts';
import type { ConfigCors } from '../_shared/cors.ts';
import { ErroreApi, gestisci } from '../_shared/http.ts';
import { limitaUtente, type ContatoreRichieste } from '../_shared/limite-richieste.ts';
import type { Log } from '../_shared/log.ts';
import { inviaATutte, type InvioPush, type IscrizionePush, type NotificaPush } from '../_shared/push.ts';

export const MAX_PROVE_ORA = 5;

export interface RepoPushProva {
  iscrizioniPush(utente: string): Promise<IscrizionePush[]>;
  eliminaIscrizione(id: string): Promise<void>;
  lingua(utente: string): Promise<Lingua>;
}

export interface DipendenzePushProva {
  cors: ConfigCors;
  log: Log;
  autentica: VerificaToken;
  contatore: ContatoreRichieste;
  /** null se le chiavi VAPID mancano. */
  push: InvioPush | null;
  repo: RepoPushProva;
  appUrl: string | undefined;
}

const TESTI: Record<Lingua, { titolo: string; testo: string }> = {
  it: { titolo: 'Notifica di prova', testo: 'Le notifiche di HoloTally funzionano su questo dispositivo.' },
  en: { titolo: 'Test notification', testo: 'HoloTally notifications work on this device.' },
};

export function creaGestorePushProva(d: DipendenzePushProva) {
  return gestisci({ metodi: ['POST'], cors: d.cors, log: d.log }, async (req) => {
    const utente = await utenteRichiesto(req, d.autentica);
    if (!d.push) throw new ErroreApi('servizio_non_configurato');
    await limitaUtente(d.contatore, 'push-prova', utente.id, MAX_PROVE_ORA, 3600);
    const iscrizioni = await d.repo.iscrizioniPush(utente.id);
    if (iscrizioni.length === 0) throw new ErroreApi('non_trovato', 'Nessun dispositivo iscritto alle notifiche.');
    const notifica: NotificaPush = { ...TESTI[await d.repo.lingua(utente.id)], url: urlApp(d.appUrl, '/app/impostazioni'), tag: 'prova' };
    const esito = await inviaATutte(d.push, iscrizioni, JSON.stringify(notifica), (id) => d.repo.eliminaIscrizione(id));
    d.log.info('push_prova', { ...esito });
    return { inviate: esito.inviate, scadute: esito.scadute };
  });
}
