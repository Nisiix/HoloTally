import { expect, test, type Page, type Route } from '@playwright/test';

const SUPABASE = 'http://supabase.test';
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
};

async function rispondi(route: Route, corpo: unknown, stato = 200): Promise<void> {
  if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
  return route.fulfill({ status: stato, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(corpo) });
}

async function simulaSupabase(page: Page, anteprima: unknown, stato = 200): Promise<void> {
  await page.route(`${SUPABASE}/functions/v1/anteprima`, (r) => rispondi(r, anteprima, stato));
  await page.route(`${SUPABASE}/rest/v1/cambi_eur**`, (r) => rispondi(r, [{ giorno: '2026-11-01', eur_per_usd: 1 }]));
  await page.route(`${SUPABASE}/auth/**`, (r) => rispondi(r, {}));
}

const movimento = (data: string, tipo: string, micro: number, stimato = false) => ({
  chain: 'solana', tx: `${data}-${tipo}`, indice_evento: 0, data, wallet: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  piattaforma: 'collector_crypt', tipo, importo_micro: micro, token: 'USDC', stimato,
});

test('anteprima senza accesso con la risposta della funzione simulata', async ({ page }) => {
  await simulaSupabase(page, {
    famiglia: 'solana',
    parziale: true,
    movimenti: [
      movimento('2026-11-03T10:00:00Z', 'acquisto_pack', 220_000_000),
      movimento('2026-11-09T10:00:00Z', 'acquisto_pack', 200_000_000, true),
      movimento('2026-11-10T10:00:00Z', 'buyback', 186_500_000),
    ],
    carte: [{ id: 1, piattaforma: 'collector_crypt', chain: 'solana', valore_dichiarato_micro: 190_000_000 }],
  });

  await page.goto('/prova');
  await expect(page.getByText('Non salviamo l\'indirizzo')).toBeVisible();
  await page.getByLabel('Indirizzo del wallet').fill('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');
  await page.getByRole('button', { name: 'Mostra il riepilogo' }).click();

  const risultato = page.locator('[data-test="risultato-anteprima"]');
  await expect(risultato).toContainText('420,00 €');
  await expect(risultato).toContainText('186,50 €');
  await expect(risultato).toContainText('190,00 €');
  await expect(risultato).toContainText('−43,50 €');
  await expect(risultato.locator('[data-test="avviso-parziale"]')).toBeVisible();
  await expect(risultato.locator('[data-test="quota-stimata"]')).toContainText('48%');
  const larghezze = await page.evaluate(() => ({ pagina: document.documentElement.scrollWidth, finestra: window.innerWidth }));
  expect(larghezze.pagina).toBeLessThanOrEqual(larghezze.finestra);
});

test('anteprima: indirizzo non valido', async ({ page }) => {
  await page.goto('/prova');
  await page.getByLabel('Indirizzo del wallet').fill('non è un indirizzo');
  await page.getByRole('button', { name: 'Mostra il riepilogo' }).click();
  await expect(page.getByText('Indirizzo non valido')).toBeVisible();
});

test('anteprima: errore della funzione con Riprova', async ({ page }) => {
  await simulaSupabase(page, { errore: { codice: 'troppe_richieste' } }, 429);
  await page.goto('/prova');
  await page.getByLabel('Indirizzo del wallet').fill('0x3c499c542cef5e3811e1192ce70d8cc03d5c3359');
  await page.getByRole('button', { name: 'Mostra il riepilogo' }).click();
  await expect(page.getByRole('alert')).toContainText('Troppe richieste');
  await expect(page.getByRole('button', { name: 'Riprova' })).toBeVisible();
});
