/** Iscrizione alle notifiche Web Push con il service worker e la chiave pubblica VAPID. */
import { configurazione } from '../config.ts';
import { ErroreServizio } from '../servizi/errori.ts';
import type { DatiIscrizionePush } from '../servizi/dati.ts';

const ATTESA_SW_MS = 10_000;

/** Chiave VAPID in base64url → byte, come richiesto da `pushManager.subscribe`. */
export function base64UrlAByte(base64: string): Uint8Array<ArrayBuffer> {
  const riempimento = '='.repeat((4 - (base64.length % 4)) % 4);
  const normale = (base64 + riempimento).replace(/-/g, '+').replace(/_/g, '/');
  const binario = atob(normale);
  const byte = new Uint8Array(new ArrayBuffer(binario.length));
  for (let i = 0; i < binario.length; i++) byte[i] = binario.charCodeAt(i);
  return byte;
}

export function pushSupportate(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

async function registrazione(): Promise<ServiceWorkerRegistration> {
  const esistente = await navigator.serviceWorker.getRegistration();
  if (esistente) return esistente;
  try {
    await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL });
  } catch {
    throw new ErroreServizio('push_non_supportate');
  }
  const attesa = new Promise<never>((_, rifiuta) => setTimeout(() => rifiuta(new ErroreServizio('push_non_supportate')), ATTESA_SW_MS));
  return Promise.race([navigator.serviceWorker.ready, attesa]);
}

export async function iscriviPush(): Promise<DatiIscrizionePush> {
  if (!pushSupportate()) throw new ErroreServizio('push_non_supportate');
  const vapid = configurazione.vapidPubblica;
  if (!vapid) throw new ErroreServizio('servizio_non_configurato');
  const permesso = await Notification.requestPermission();
  if (permesso !== 'granted') throw new ErroreServizio('push_negate');
  const reg = await registrazione();
  const iscrizione =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlAByte(vapid) }));
  const chiavi = iscrizione.toJSON().keys ?? {};
  if (!chiavi.p256dh || !chiavi.auth) throw new ErroreServizio('push_non_supportate');
  return { endpoint: iscrizione.endpoint, p256dh: chiavi.p256dh, auth: chiavi.auth };
}

/** Annulla l'iscrizione di questo dispositivo; restituisce l'endpoint da togliere dal database. */
export async function disiscriviPush(): Promise<string | null> {
  if (!pushSupportate()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  const iscrizione = await reg?.pushManager.getSubscription();
  if (!iscrizione) return null;
  const endpoint = iscrizione.endpoint;
  await iscrizione.unsubscribe();
  return endpoint;
}
