import { describe, expect, it, vi } from 'vitest';
import { accediConGoogle, esci, impostaClientAuthPerTest, inviaCodice, leggiSessione, verificaCodice, type ClientAuth } from './auth.ts';
import { avviaSessione, impostaSessionePerTest, ricaricaSessione, statoSessione, useSessione } from '../composables/useSessione.ts';

const ok = <T>(data: T) => Promise.resolve({ data, error: null });
const ko = (error: unknown) => Promise.resolve({ data: null, error });

function clientFinto(parziale: Partial<{ [K in keyof ClientAuth]: unknown }> = {}): ClientAuth {
  return {
    emailOtp: { sendVerificationOtp: vi.fn(() => ok({ success: true })) },
    signIn: { emailOtp: vi.fn(() => ok({ token: 't' })), social: vi.fn(() => ok({ url: 'https://accounts.google.com/x', redirect: true })) },
    getSession: vi.fn(() => ok(null)),
    signOut: vi.fn(() => ok({ success: true })),
    ...parziale,
  } as ClientAuth;
}

describe('accesso con Better Auth', () => {
  it('invia il codice di tipo sign-in e lo verifica', async () => {
    const c = clientFinto();
    impostaClientAuthPerTest(c);
    await inviaCodice('a@b.it');
    await verificaCodice('a@b.it', '123456');
    expect(c.emailOtp.sendVerificationOtp).toHaveBeenCalledWith({ email: 'a@b.it', type: 'sign-in' });
    expect(c.signIn.emailOtp).toHaveBeenCalledWith({ email: 'a@b.it', otp: '123456' });
  });

  it('codice sbagliato, limite del Worker e rete diventano codici noti', async () => {
    impostaClientAuthPerTest(clientFinto({ signIn: { emailOtp: () => ko({ code: 'INVALID_OTP', message: 'Invalid OTP', status: 400 }), social: vi.fn() } }));
    await expect(verificaCodice('a@b.it', '000000')).rejects.toMatchObject({ codice: 'codice_non_valido' });
    impostaClientAuthPerTest(clientFinto({ emailOtp: { sendVerificationOtp: () => ko({ errore: { codice: 'troppe_richieste' }, status: 429 }) } }));
    await expect(inviaCodice('a@b.it')).rejects.toMatchObject({ codice: 'troppe_richieste' });
    impostaClientAuthPerTest(clientFinto({ emailOtp: { sendVerificationOtp: () => ko({ errore: { codice: 'servizio_non_configurato' }, status: 503 }) } }));
    await expect(inviaCodice('a@b.it')).rejects.toMatchObject({ codice: 'servizio_non_configurato' });
    impostaClientAuthPerTest(clientFinto({ emailOtp: { sendVerificationOtp: () => Promise.reject(new TypeError('Failed to fetch')) } }));
    await expect(inviaCodice('a@b.it')).rejects.toMatchObject({ codice: 'rete' });
  });

  it('Google: ritorno su un percorso interno, errori su Accedi', async () => {
    const c = clientFinto();
    impostaClientAuthPerTest(c);
    await accediConGoogle('/app/wallet', '/accedi');
    expect(c.signIn.social).toHaveBeenCalledWith({ provider: 'google', callbackURL: '/app/wallet', errorCallbackURL: '/accedi' });
  });

  it('legge l\'utente della sessione, null senza sessione', async () => {
    impostaClientAuthPerTest(clientFinto({ getSession: () => ok({ session: {}, user: { id: 'u1', email: 'a@b.it' } }) }));
    expect(await leggiSessione()).toEqual({ id: 'u1', email: 'a@b.it' });
    impostaClientAuthPerTest(clientFinto());
    expect(await leggiSessione()).toBeNull();
  });
});

describe('useSessione', () => {
  it('ricarica la sessione dopo l\'accesso e la azzera all\'uscita', async () => {
    impostaSessionePerTest(null);
    const c = clientFinto({ getSession: vi.fn(() => ok({ user: { id: 'u1', email: 'a@b.it' } })) });
    impostaClientAuthPerTest(c);
    await avviaSessione();
    expect(statoSessione().idUtente).toBeNull();
    await ricaricaSessione();
    expect(statoSessione()).toMatchObject({ pronta: true, idUtente: 'u1', email: 'a@b.it' });
    const s = useSessione();
    expect(s.autenticato.value).toBe(true);
    await s.esci();
    expect(c.signOut).toHaveBeenCalled();
    expect(s.autenticato.value).toBe(false);
  });

  it('se l\'API non risponde l\'utente risulta fuori, senza errori', async () => {
    impostaClientAuthPerTest(clientFinto({ getSession: () => Promise.reject(new TypeError('Failed to fetch')) }));
    await ricaricaSessione();
    expect(statoSessione()).toMatchObject({ pronta: true, idUtente: null });
  });

  it('esci azzera lo stato anche se la chiamata fallisce', async () => {
    impostaSessionePerTest({ idUtente: 'u1' });
    impostaClientAuthPerTest(clientFinto({ signOut: () => ko({ status: 500 }) }));
    await expect(esci()).rejects.toMatchObject({ codice: 'errore_interno' });
    const s = useSessione();
    await expect(s.esci()).rejects.toBeTruthy();
    expect(s.autenticato.value).toBe(false);
  });
});
