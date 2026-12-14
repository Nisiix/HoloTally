import { expect, test } from '@playwright/test';
import { conStato, simulaApi } from './api.ts';

const EMAIL = 'persona@example.com';

test('accesso con il codice via email e area riservata con i dati dell\'API', async ({ page }) => {
  let dentro = false;
  const richieste = await simulaApi(page, {
    'GET /api/auth/get-session': () => (dentro ? { session: { id: 's1' }, user: { id: 'u1', email: EMAIL } } : null),
    'POST /api/auth/email-otp/send-verification-otp': { success: true },
    'POST /api/auth/sign-in/email-otp': (r: { postDataJSON(): { otp?: string } }) => {
      if (r.postDataJSON().otp !== '123456') return conStato(400, { code: 'INVALID_OTP', message: 'Invalid OTP' });
      dentro = true;
      return { token: 't', user: { id: 'u1', email: EMAIL } };
    },
    'GET /api/dati/wallet': [],
    'GET /api/dati/piano': { piano: 'free' },
    'GET /api/dati/pro-attivo': { proAttivo: false },
    'GET /api/dati/abbonamento': null,
  });

  await page.goto('/app/wallet');
  await expect(page).toHaveURL(/\/accedi\?dopo=/);
  await page.getByLabel('Email').fill(EMAIL);
  await page.getByRole('button', { name: 'Ricevi il codice' }).click();
  await expect(page.getByText(`Abbiamo inviato il codice a ${EMAIL}`)).toBeVisible();

  await page.getByLabel('Codice di 6 cifre').fill('000000');
  await page.getByRole('button', { name: 'Accedi', exact: true }).click();
  await expect(page.getByText('Codice errato o scaduto')).toBeVisible();

  await page.getByLabel('Codice di 6 cifre').fill('123456');
  await page.getByRole('button', { name: 'Accedi', exact: true }).click();
  await expect(page).toHaveURL(/\/app\/wallet$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Wallet');

  const invio = richieste.find((r) => r.url().endsWith('/api/auth/email-otp/send-verification-otp'));
  expect(invio?.postDataJSON()).toEqual({ email: EMAIL, type: 'sign-in' });
  expect(richieste.some((r) => r.url().endsWith('/api/dati/wallet'))).toBe(true);
});

test('accesso: troppe richieste di codici', async ({ page }) => {
  await simulaApi(page, {
    'GET /api/auth/get-session': null,
    'POST /api/auth/email-otp/send-verification-otp': conStato(429, { errore: { codice: 'troppe_richieste' } }),
  });
  await page.goto('/accedi');
  await page.getByLabel('Email').fill(EMAIL);
  await page.getByRole('button', { name: 'Ricevi il codice' }).click();
  await expect(page.getByText('Troppe richieste in poco tempo')).toBeVisible();
});
