/** Invio delle notifiche push web con VAPID tramite jsr:@negrel/webpush (solo index.ts, Deno). */
import * as webpush from '@negrel/webpush';
import { env } from './ambiente.ts';
import type { InvioPush } from './push.ts';
import { chiaviVapidJwk } from './vapid.ts';

/** Le notifiche non consegnate entro un giorno non servono più. */
const TTL_SECONDI = 24 * 3600;

export async function pushDaEnv(): Promise<InvioPush | null> {
  const pubblica = env('VAPID_PUBLIC_KEY');
  const privata = env('VAPID_PRIVATE_KEY');
  const soggetto = env('VAPID_SUBJECT');
  if (!pubblica || !privata || !soggetto) return null;
  const vapidKeys = await webpush.importVapidKeys(chiaviVapidJwk(pubblica, privata));
  const server = await webpush.ApplicationServer.new({ contactInformation: soggetto, vapidKeys });
  return {
    async invia(i, contenuto) {
      try {
        await server.subscribe({ endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } }).pushTextMessage(contenuto, { ttl: TTL_SECONDI });
        return 'inviata';
      } catch (e) {
        if (e instanceof webpush.PushMessageError) {
          const stato = e.response.status;
          return stato === 404 || stato === 410 ? 'scaduta' : 'errore';
        }
        return 'errore';
      }
    },
  };
}
