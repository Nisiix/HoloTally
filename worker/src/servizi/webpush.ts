/**
 * Notifiche push web con Web Crypto, senza librerie: cifratura del contenuto `aes128gcm`
 * (RFC 8291 e RFC 8188) e autenticazione VAPID (RFC 8292, JWT ES256). Sostituisce
 * jsr:@negrel/webpush, che esiste solo per Deno. Stessa interfaccia `InvioPush` dei gestori.
 */
import type { InvioPush } from '../../../supabase/functions/_shared/push.ts';
import { chiaviVapidJwk, daBase64Url, inBase64Url } from '../../../supabase/functions/_shared/vapid.ts';

/** Le notifiche non consegnate entro un giorno non servono più. */
export const TTL_SECONDI = 24 * 3600;
const DURATA_JWT_SECONDI = 12 * 3600;
const DIMENSIONE_RECORD = 4096;

const testo = new TextEncoder();

function unisci(...parti: Uint8Array[]): Uint8Array {
  const totale = parti.reduce((n, p) => n + p.length, 0);
  const r = new Uint8Array(totale);
  let i = 0;
  for (const p of parti) {
    r.set(p, i);
    i += p.length;
  }
  return r;
}

async function hkdf(sale: Uint8Array, ikm: Uint8Array, info: Uint8Array, byte: number): Promise<Uint8Array> {
  const chiave = await crypto.subtle.importKey('raw', ikm as BufferSource, 'HKDF', false, ['deriveBits']);
  const bit = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: sale as BufferSource, info: info as BufferSource }, chiave, byte * 8);
  return new Uint8Array(bit);
}

/**
 * Cifra il contenuto per un'iscrizione (chiave pubblica `p256dh` e segreto `auth` in base64url).
 * `effimera` e `sale` si passano solo nei test per avere un risultato deterministico.
 */
export async function cifraContenuto(
  contenuto: Uint8Array,
  p256dh: string,
  auth: string,
  opzioni: { effimera?: CryptoKeyPair; sale?: Uint8Array } = {},
): Promise<Uint8Array> {
  const pubblicaUa = daBase64Url(p256dh);
  const segretoAuth = daBase64Url(auth);
  if (pubblicaUa.length !== 65 || segretoAuth.length < 16) throw new RangeError('Iscrizione push non valida');
  const chiaveUa = await crypto.subtle.importKey('raw', pubblicaUa as BufferSource, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const effimera = opzioni.effimera ?? ((await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair);
  const pubblicaAs = new Uint8Array((await crypto.subtle.exportKey('raw', effimera.publicKey)) as ArrayBuffer);
  const condiviso = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: chiaveUa } as unknown as SubtleCryptoDeriveKeyAlgorithm, effimera.privateKey, 256));

  // RFC 8291 §3.4: IKM dal segreto condiviso e dal segreto auth dell'iscrizione.
  const infoChiave = unisci(testo.encode('WebPush: info\0'), pubblicaUa, pubblicaAs);
  const ikm = await hkdf(segretoAuth, condiviso, infoChiave, 32);
  const sale = opzioni.sale ?? crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(sale, ikm, testo.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(sale, ikm, testo.encode('Content-Encoding: nonce\0'), 12);

  // Un solo record: contenuto seguito dal delimitatore 0x02 (ultimo record, senza riempimento).
  if (contenuto.length + 1 + 16 > DIMENSIONE_RECORD) throw new RangeError('Contenuto push troppo grande');
  const chiaveAes = await crypto.subtle.importKey('raw', cek as BufferSource, 'AES-GCM', false, ['encrypt']);
  const cifrato = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce as BufferSource }, chiaveAes, unisci(contenuto, Uint8Array.of(2)) as BufferSource),
  );

  // Intestazione RFC 8188: sale (16) | dimensione del record (4, big endian) | lunghezza id (1) | id = chiave effimera.
  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, DIMENSIONE_RECORD);
  return unisci(sale, rs, Uint8Array.of(pubblicaAs.length), pubblicaAs, cifrato);
}

/** JWT VAPID firmato ES256 per l'origine del servizio push. */
export async function jwtVapid(privata: CryptoKey, audience: string, soggetto: string, oraSecondi: number): Promise<string> {
  const json = (o: unknown) => inBase64Url(testo.encode(JSON.stringify(o)));
  const daFirmare = `${json({ typ: 'JWT', alg: 'ES256' })}.${json({ aud: audience, exp: oraSecondi + DURATA_JWT_SECONDI, sub: soggetto })}`;
  const firma = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privata, testo.encode(daFirmare) as BufferSource);
  return `${daFirmare}.${inBase64Url(new Uint8Array(firma))}`;
}

export interface ConfigWebPush {
  pubblica: string;
  privata: string;
  soggetto: string;
  fetch: typeof fetch;
  ora?: () => Date;
}

/** Invio VAPID; lancia RangeError se le chiavi non sono valide. */
export async function creaInvioPush(c: ConfigWebPush): Promise<InvioPush> {
  const jwk = chiaviVapidJwk(c.pubblica, c.privata);
  const privata = await crypto.subtle.importKey('jwk', jwk.privateKey, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const ora = c.ora ?? (() => new Date());
  return {
    async invia(i, contenuto) {
      let url: URL;
      try {
        url = new URL(i.endpoint);
      } catch {
        return 'scaduta';
      }
      if (url.protocol !== 'https:') return 'scaduta';
      const corpo = await cifraContenuto(testo.encode(contenuto), i.p256dh, i.auth);
      const jwt = await jwtVapid(privata, url.origin, c.soggetto, Math.floor(ora().getTime() / 1000));
      try {
        const r = await c.fetch(url.toString(), {
          method: 'POST',
          headers: {
            Authorization: `vapid t=${jwt}, k=${c.pubblica}`,
            'Content-Encoding': 'aes128gcm',
            'Content-Type': 'application/octet-stream',
            TTL: String(TTL_SECONDI),
            Urgency: 'normal',
          },
          body: corpo as BodyInit,
        });
        await r.body?.cancel();
        if (r.ok) return 'inviata';
        return r.status === 404 || r.status === 410 ? 'scaduta' : 'errore';
      } catch {
        return 'errore';
      }
    },
  };
}
