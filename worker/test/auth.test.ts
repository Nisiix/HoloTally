/** Accesso con Better Auth su D1: codice via email, cookie di sessione, protezione delle rotte, limiti. */
import { describe, expect, it } from 'vitest';
import { eUuid } from '../../supabase/functions/_shared/validazione.ts';
import { linguaDa, testiCodice } from '../src/auth/testi.ts';
import { ripulisciMessaggio } from '../src/auth/index.ts';
import { MAX_INVII_EMAIL } from '../src/rotte/auth.ts';
import { corpo, creaBanco } from './api.ts';

describe('accesso con codice via email', () => {
  it('invia un codice di 6 cifre con Resend, lo verifica e imposta un cookie httpOnly, Secure, SameSite=Lax', async () => {
    const b = creaBanco();
    const invio = await b.richiesta('POST', '/api/auth/email-otp/send-verification-otp', {
      corpo: { email: 'Mario@Esempio.it', type: 'sign-in' },
      intestazioni: { 'Accept-Language': 'it-IT,it;q=0.9' },
    });
    expect(invio.status).toBe(200);
    const email = b.chiamate.find((c) => c.url === 'https://api.resend.com/emails')!;
    expect(email.intestazioni.get('Authorization')).toBe('Bearer re_prova');
    const inviata = JSON.parse(email.corpo) as { to: string[]; subject: string; text: string };
    expect(inviata.to).toEqual(['mario@esempio.it']);
    expect(inviata.subject).toBe('Il tuo codice di accesso a HoloTally');
    const codice = /\b(\d{6})\b/.exec(inviata.text)![1]!;

    const verifica = await b.richiesta('POST', '/api/auth/sign-in/email-otp', { corpo: { email: 'mario@esempio.it', otp: codice } });
    expect(verifica.status).toBe(200);
    const [cookie] = verifica.headers.getSetCookie();
    expect(cookie).toMatch(/^__Secure-holotally\.session_token=/);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Lax');
    const { user } = await corpo<{ user: { id: string } }>(verifica);
    expect(eUuid(user.id)).toBe(true);

    // Il codice non è salvato in chiaro.
    const salvato = await b.db.prepare('select value from verification').first<string>('value');
    expect(salvato ?? '').not.toContain(codice);
  });

  it('codice sbagliato: nessuna sessione', async () => {
    const b = creaBanco();
    await b.richiesta('POST', '/api/auth/email-otp/send-verification-otp', { corpo: { email: 'a@esempio.it', type: 'sign-in' } });
    const r = await b.richiesta('POST', '/api/auth/sign-in/email-otp', { corpo: { email: 'a@esempio.it', otp: '000000' } });
    expect(r.status).toBe(400);
    expect(r.headers.getSetCookie()).toEqual([]);
  });

  it("l'email in inglese con Accept-Language en", async () => {
    const b = creaBanco();
    await b.richiesta('POST', '/api/auth/email-otp/send-verification-otp', {
      corpo: { email: 'a@esempio.it', type: 'sign-in' },
      intestazioni: { 'Accept-Language': 'en-GB' },
    });
    const inviata = JSON.parse(b.chiamate[0]!.corpo) as { subject: string };
    expect(inviata.subject).toBe('Your HoloTally sign-in code');
  });

  it("l'indirizzo email non finisce mai nei log", async () => {
    const b = creaBanco();
    await b.accedi('riservato@esempio.it');
    await b.richiesta('POST', '/api/auth/sign-in/email-otp', { corpo: { email: 'riservato@esempio.it', otp: '123' } });
    expect(b.log.join('\n')).not.toContain('riservato');
  });

  it('limite di invii per indirizzo email (su D1, con chiave HMAC)', async () => {
    const b = creaBanco();
    const invia = () => b.richiesta('POST', '/api/auth/email-otp/send-verification-otp', { corpo: { email: 'x@esempio.it', type: 'sign-in' } });
    for (let i = 0; i < MAX_INVII_EMAIL; i++) expect((await invia()).status).toBe(200);
    const bloccata = await invia();
    expect(bloccata.status).toBe(429);
    expect(await corpo(bloccata)).toEqual({ errore: { codice: 'troppe_richieste' } });
    const chiavi = await b.db.prepare('select chiave from limiti_richieste').all<{ chiave: string }>();
    expect(chiavi.results.map((r) => r.chiave).join()).not.toContain('esempio');
  });

  it('senza segreto di Better Auth: servizio_non_configurato', async () => {
    const b = creaBanco({ BETTER_AUTH_SECRET: '' });
    const r = await b.richiesta('POST', '/api/auth/email-otp/send-verification-otp', { corpo: { email: 'a@esempio.it', type: 'sign-in' } });
    expect(r.status).toBe(503);
  });

  it('senza Resend configurato l\'invio del codice risponde 503 invece di fingere un successo', async () => {
    const b = creaBanco({ RESEND_API_KEY: '' });
    const r = await b.richiesta('POST', '/api/auth/email-otp/send-verification-otp', { corpo: { email: 'a@esempio.it', type: 'sign-in' } });
    expect(r.status).toBe(503);
    expect(await corpo(r)).toEqual({ errore: { codice: 'servizio_non_configurato' } });
  });

  it('Google è attivo solo con i segreti', async () => {
    const senza = creaBanco();
    const r1 = await senza.richiesta('POST', '/api/auth/sign-in/social', { corpo: { provider: 'google', callbackURL: '/app' } });
    expect(r1.status).not.toBe(200);
    const con = creaBanco({ GOOGLE_CLIENT_ID: 'id-google', GOOGLE_CLIENT_SECRET: 'segreto-google' });
    const r2 = await con.richiesta('POST', '/api/auth/sign-in/social', { corpo: { provider: 'google', callbackURL: '/app' } });
    expect(r2.status).toBe(200);
    const { url } = await corpo<{ url: string }>(r2);
    expect(new URL(url).host).toBe('accounts.google.com');
    expect(new URL(url).searchParams.get('redirect_uri')).toBe('https://holotally.esempio.dev/api/auth/callback/google');
  });
});

describe('sessione e protezione delle rotte', () => {
  it('senza sessione le rotte dell\'utente rispondono 401 non_autenticato', async () => {
    const b = creaBanco();
    for (const [metodo, percorso] of [
      ['GET', '/api/dati/wallet'],
      ['GET', '/api/dati/movimenti'],
      ['GET', '/api/dati/piano'],
      ['POST', '/api/funzioni/wallet-nonce'],
      ['POST', '/api/funzioni/account-elimina'],
    ] as const) {
      const r = await b.richiesta(metodo, percorso, metodo === 'POST' ? { corpo: {} } : {});
      expect(r.status, percorso).toBe(401);
      expect(await corpo(r)).toEqual({ errore: { codice: 'non_autenticato' } });
    }
  });

  it('un cookie falso non vale come sessione', async () => {
    const b = creaBanco();
    const r = await b.richiesta('GET', '/api/dati/wallet', { cookie: '__Secure-holotally.session_token=falso.firma' });
    expect(r.status).toBe(401);
  });

  it('con la sessione si leggono i propri dati; dopo l\'uscita no', async () => {
    const b = creaBanco();
    const { cookie } = await b.accedi('utente@esempio.it');
    expect((await b.richiesta('GET', '/api/dati/wallet', { cookie })).status).toBe(200);
    const sessione = await b.richiesta('GET', '/api/auth/get-session', { cookie });
    expect((await corpo<{ user: { email: string } }>(sessione)).user.email).toBe('utente@esempio.it');
    const uscita = await b.richiesta('POST', '/api/auth/sign-out', { cookie, corpo: {} });
    expect(uscita.status).toBe(200);
    expect((await b.richiesta('GET', '/api/dati/wallet', { cookie })).status).toBe(401);
  });

  it('una richiesta da un\'altra origine viene rifiutata da Better Auth', async () => {
    const b = creaBanco();
    const { cookie } = await b.accedi('utente@esempio.it');
    const r = await b.richiesta('POST', '/api/auth/update-user', { cookie, corpo: { name: 'x' }, intestazioni: { Origin: 'https://malevolo.esempio' } });
    expect(r.status).toBe(403);
  });
});

describe('testi e log', () => {
  it('lingua da Accept-Language: inglese solo se preferito', () => {
    expect(linguaDa('en-US,en;q=0.9')).toBe('en');
    expect(linguaDa('it-IT,en;q=0.5')).toBe('it');
    expect(linguaDa(null)).toBe('it');
  });

  it('testi del codice: niente inviti a giocare, codice solo numerico', () => {
    const t = testiCodice('123456', 'it');
    expect(t.testo).toContain('123456');
    expect(t.html).toContain('lang="it"');
    expect(() => testiCodice('<b>', 'it')).toThrow();
  });

  it('i messaggi di Better Auth vengono ripuliti da email e token', () => {
    expect(ripulisciMessaggio('Utente mario.rossi@esempio.it non trovato, token abcdefghijklmnopqrstuvwxyz123456')).toBe(
      'Utente [email] non trovato, token [valore]',
    );
  });
});
