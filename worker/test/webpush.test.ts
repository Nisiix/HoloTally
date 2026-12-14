/** Push web senza librerie: la cifratura aes128gcm si decifra con la chiave dell'iscrizione e il JWT VAPID è valido. */
import { describe, expect, it } from 'vitest';
import { daBase64Url, inBase64Url } from '../../supabase/functions/_shared/vapid.ts';
import { cifraContenuto, creaInvioPush, jwtVapid } from '../src/servizi/webpush.ts';

const testo = new TextEncoder();

async function hkdf(sale: Uint8Array, ikm: Uint8Array, info: Uint8Array, byte: number): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', ikm as BufferSource, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: sale as BufferSource, info: info as BufferSource }, k, byte * 8));
}

/** Decifratura lato browser (RFC 8291), scritta qui in modo indipendente per il test. */
async function decifra(corpo: Uint8Array, ua: CryptoKeyPair, auth: Uint8Array): Promise<string> {
  const sale = corpo.slice(0, 16);
  const lunghezzaId = corpo[20]!;
  const pubblicaAs = corpo.slice(21, 21 + lunghezzaId);
  const cifrato = corpo.slice(21 + lunghezzaId);
  const chiaveAs = await crypto.subtle.importKey('raw', pubblicaAs as BufferSource, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const condiviso = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: chiaveAs } as never, ua.privateKey, 256));
  const pubblicaUa = new Uint8Array((await crypto.subtle.exportKey('raw', ua.publicKey)) as ArrayBuffer);
  const info = new Uint8Array([...testo.encode('WebPush: info\0'), ...pubblicaUa, ...pubblicaAs]);
  const ikm = await hkdf(auth, condiviso, info, 32);
  const cek = await hkdf(sale, ikm, testo.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(sale, ikm, testo.encode('Content-Encoding: nonce\0'), 12);
  const k = await crypto.subtle.importKey('raw', cek as BufferSource, 'AES-GCM', false, ['decrypt']);
  const chiaro = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce as BufferSource }, k, cifrato as BufferSource));
  expect(chiaro.at(-1)).toBe(2);
  return new TextDecoder().decode(chiaro.slice(0, -1));
}

async function iscrizione() {
  const ua = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const p256dh = inBase64Url(new Uint8Array((await crypto.subtle.exportKey('raw', ua.publicKey)) as ArrayBuffer));
  return { ua, auth, p256dh, authB64: inBase64Url(auth) };
}

describe('push web', () => {
  it('cifratura identica al vettore di prova della RFC 8291 (appendice A)', async () => {
    const asPub = daBase64Url('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8');
    const jwk = { kty: 'EC', crv: 'P-256', x: inBase64Url(asPub.slice(1, 33)), y: inBase64Url(asPub.slice(33)), d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' };
    const privateKey = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const publicKey = await crypto.subtle.importKey('raw', asPub as BufferSource, { name: 'ECDH', namedCurve: 'P-256' }, true, []);
    const corpo = await cifraContenuto(
      testo.encode('When I grow up, I want to be a watermelon'),
      'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
      'BTBZMqHH6r4Tts7J_aSIgg',
      { effimera: { privateKey, publicKey }, sale: daBase64Url('DGv6ra1nlYgDCS1FRnbzlw') },
    );
    expect(inBase64Url(corpo)).toBe(
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
    );
  });

  it('il contenuto cifrato si decifra con la chiave privata dell\'iscrizione', async () => {
    const i = await iscrizione();
    const corpo = await cifraContenuto(testo.encode('{"titolo":"Prova"}'), i.p256dh, i.authB64);
    expect(new DataView(corpo.buffer, corpo.byteOffset).getUint32(16)).toBe(4096);
    expect(await decifra(corpo, i.ua, i.auth)).toBe('{"titolo":"Prova"}');
  });

  it('iscrizione non valida o contenuto troppo grande: errore', async () => {
    const i = await iscrizione();
    await expect(cifraContenuto(testo.encode('x'), 'abc', i.authB64)).rejects.toThrow(RangeError);
    await expect(cifraContenuto(new Uint8Array(5000), i.p256dh, i.authB64)).rejects.toThrow(RangeError);
  });

  it('JWT VAPID ES256 verificabile con la chiave pubblica', async () => {
    const k = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    const jwt = await jwtVapid(k.privateKey, 'https://push.esempio', 'mailto:a@esempio.dev', 1_000);
    const [h, p, s] = jwt.split('.') as [string, string, string];
    expect(JSON.parse(new TextDecoder().decode(daBase64Url(p)))).toEqual({ aud: 'https://push.esempio', exp: 1_000 + 12 * 3600, sub: 'mailto:a@esempio.dev' });
    const valida = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k.publicKey, daBase64Url(s) as BufferSource, testo.encode(`${h}.${p}`));
    expect(valida).toBe(true);
  });

  it('esiti: 201 inviata, 404/410 scaduta, altro errore, endpoint non https scaduta', async () => {
    const k = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign'])) as CryptoKeyPair;
    const pubblica = inBase64Url(new Uint8Array((await crypto.subtle.exportKey('raw', k.publicKey)) as ArrayBuffer));
    const privata = ((await crypto.subtle.exportKey('jwk', k.privateKey)) as JsonWebKey).d!;
    let stato = 201;
    const invio = await creaInvioPush({ pubblica, privata, soggetto: 'mailto:a@esempio.dev', fetch: async () => new Response(null, { status: stato }) });
    const i = await iscrizione();
    const voce = { id: '1', endpoint: 'https://push.esempio/1', p256dh: i.p256dh, auth: i.authB64 };
    expect(await invio.invia(voce, 'x')).toBe('inviata');
    stato = 410;
    expect(await invio.invia(voce, 'x')).toBe('scaduta');
    stato = 500;
    expect(await invio.invia(voce, 'x')).toBe('errore');
    expect(await invio.invia({ ...voce, endpoint: 'http://push.esempio/1' }, 'x')).toBe('scaduta');
    await expect(creaInvioPush({ pubblica: 'x', privata: 'y', soggetto: 's', fetch })).rejects.toThrow();
  });
});
