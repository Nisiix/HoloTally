/**
 * Service worker di HoloTally: copia locale dei file dell'app (modalità offline) e notifiche push.
 * Scritto senza librerie: vite-plugin-pwa vi inserisce l'elenco dei file in `self.__WB_MANIFEST`.
 * Tutti i percorsi sono relativi al suo ambito, così funziona sia alla radice del dominio
 * sia in una sottocartella (GitHub Pages: /HoloTally/).
 */
import { risolviNellAmbito } from './percorso-base.ts';

interface VoceManifesto {
  url: string;
  revision: string | null;
}

interface EventoEstendibile extends Event {
  waitUntil(promessa: Promise<unknown>): void;
}
interface EventoFetch extends EventoEstendibile {
  request: Request;
  respondWith(risposta: Promise<Response> | Response): void;
}
interface EventoPush extends EventoEstendibile {
  data: { json(): unknown; text(): string } | null;
}
interface EventoClicNotifica extends EventoEstendibile {
  notification: Notification & { data?: { url?: string } };
}
interface ClientFinestra {
  url: string;
  focus(): Promise<unknown>;
  navigate?(url: string): Promise<unknown>;
}
interface AmbitoServiceWorker {
  location: Location;
  registration: {
    scope: string;
    showNotification(titolo: string, opzioni?: NotificationOptions): Promise<void>;
  };
  clients: {
    claim(): Promise<void>;
    matchAll(opzioni: { type: 'window'; includeUncontrolled: boolean }): Promise<ClientFinestra[]>;
    openWindow(url: string): Promise<unknown>;
  };
  skipWaiting(): Promise<void>;
  addEventListener(tipo: string, gestore: (evento: never) => void): void;
}

const sw = self as unknown as AmbitoServiceWorker;
const CACHE = 'holotally-v1';
// Il nome `self.__WB_MANIFEST` deve restare letterale: vite-plugin-pwa lo sostituisce con l'elenco dei file.
const manifesto: VoceManifesto[] = (self as unknown as { __WB_MANIFEST: VoceManifesto[] }).__WB_MANIFEST;
const AMBITO = sw.registration.scope;
// vite-plugin-pwa può elencare due volte icone e favicon (includeAssets, icone del manifest e
// globPatterns): Cache.addAll rifiuta i doppioni e l'installazione fallirebbe.
const FILE = [...new Set(manifesto.map((v) => new URL(v.url, AMBITO).href))];
const GUSCIO = new URL('200.html', AMBITO).href;

sw.addEventListener('install', (evento: EventoEstendibile) => {
  evento.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILE))
      .then(() => sw.skipWaiting()),
  );
});

sw.addEventListener('activate', (evento: EventoEstendibile) => {
  evento.waitUntil(
    caches
      .keys()
      .then((chiavi) => Promise.all(chiavi.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => sw.clients.claim()),
  );
});

sw.addEventListener('fetch', (evento: EventoFetch) => {
  const richiesta = evento.request;
  if (richiesta.method !== 'GET') return;
  const url = new URL(richiesta.url);
  if (!url.href.startsWith(AMBITO)) return;
  if (richiesta.mode === 'navigate') {
    // Prima la rete (pagine pre-generate aggiornate), poi la pagina dell'app salvata.
    // La copia salvata si ricostruisce: i Workers static assets rispondono a /200.html con un
    // reindirizzamento verso /200, e una risposta "redirected" non può servire una navigazione.
    evento.respondWith(
      fetch(richiesta).catch(async () => {
        const guscio = await caches.match(GUSCIO);
        return guscio ? new Response(guscio.body, { status: 200, headers: guscio.headers }) : Response.error();
      }),
    );
    return;
  }
  if (FILE.includes(url.href)) {
    evento.respondWith(caches.match(richiesta).then((salvata) => salvata ?? fetch(richiesta)));
  }
});

interface DatiNotifica {
  titolo?: string;
  testo?: string;
  title?: string;
  body?: string;
  url?: string;
  tag?: string;
}

sw.addEventListener('push', (evento: EventoPush) => {
  let dati: DatiNotifica = {};
  try {
    dati = (evento.data?.json() as DatiNotifica) ?? {};
  } catch {
    dati = { testo: evento.data?.text() };
  }
  evento.waitUntil(
    sw.registration.showNotification(dati.titolo ?? dati.title ?? 'HoloTally', {
      body: dati.testo ?? dati.body ?? '',
      icon: new URL('icons/icon-192.png', AMBITO).href,
      badge: new URL('favicon-32.png', AMBITO).href,
      ...(dati.tag ? { tag: dati.tag } : {}),
      data: { url: dati.url ?? '/app/limiti' },
    }),
  );
});

sw.addEventListener('notificationclick', (evento: EventoClicNotifica) => {
  evento.notification.close();
  const destinazione = risolviNellAmbito(evento.notification.data?.url, AMBITO, '/app');
  evento.waitUntil(
    sw.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((finestre) => {
      const aperta = finestre.find((f) => f.url.startsWith(AMBITO));
      if (aperta) return aperta.navigate?.(destinazione).then(() => aperta.focus()) ?? aperta.focus();
      return sw.clients.openWindow(destinazione);
    }),
  );
});
