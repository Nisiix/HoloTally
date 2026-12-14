import { expect, test, type Page } from '@playwright/test';
import { conStato, simulaApi } from './api.ts';

async function simulaAnteprima(page: Page, anteprima: unknown) {
  return simulaApi(page, {
    'POST /api/funzioni/anteprima': anteprima,
    'GET /api/dati/cambi': [{ giorno: '2026-11-01', eur_per_usd: 1 }],
  });
}

const movimento = (data: string, tipo: string, micro: number, stimato = false) => ({
  chain: 'solana', tx: `${data}-${tipo}`, indice_evento: 0, data, wallet: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  piattaforma: 'collector_crypt', tipo, importo_micro: micro, token: 'USDC', stimato,
});

test('anteprima senza accesso con la risposta della funzione simulata', async ({ page }) => {
  const richieste = await simulaAnteprima(page, {
    famiglia: 'solana',
    parziale: true,
    limiteTransazioni: 20,
    transazioni: 3,
    chainLette: ['solana'],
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
  const nota = risultato.locator('[data-test="avviso-parziale"]');
  await expect(nota).toContainText('solo le transazioni più recenti');
  await expect(nota).toContainText('storico completo');
  await expect(nota).toContainText('ultime 20 transazioni');
  await expect(nota).toContainText('lette: 3');
  const chiamata = richieste.find((r) => r.url().endsWith('/api/funzioni/anteprima'));
  expect(chiamata?.postDataJSON()).toEqual({ indirizzo: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' });
  expect(richieste.some((r) => new URL(r.url()).search === '?dal=2026-11-03')).toBe(true);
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
  await simulaAnteprima(page, conStato(429, { errore: { codice: 'troppe_richieste' } }));
  await page.goto('/prova');
  await page.getByLabel('Indirizzo del wallet').fill('0x3c499c542cef5e3811e1192ce70d8cc03d5c3359');
  await page.getByRole('button', { name: 'Mostra il riepilogo' }).click();
  await expect(page.getByRole('alert')).toContainText('Troppe richieste');
  await expect(page.getByRole('button', { name: 'Riprova' })).toBeVisible();
});

test('anteprima senza acquisti: la nota dice che è stata letta solo la parte recente', async ({ page }) => {
  await simulaAnteprima(page, { movimenti: [], parziale: true, limiteTransazioni: 20, transazioni: 0, chainLette: ['polygon', 'base'] });
  await page.goto('/prova');
  await page.getByLabel('Indirizzo del wallet').fill('0x3c499c542cef5e3811e1192ce70d8cc03d5c3359');
  await page.getByRole('button', { name: 'Mostra il riepilogo' }).click();
  const risultato = page.locator('[data-test="risultato-anteprima"]');
  await expect(risultato).toContainText('Nessun acquisto di pack trovato');
  await expect(risultato.locator('[data-test="avviso-parziale"]')).toContainText('solo le transazioni più recenti');
  await expect(risultato.locator('[data-test="avviso-parziale"]')).not.toContainText('Solana');
  await expect(risultato.getByRole('link', { name: 'Accedi per salvarlo' })).toBeVisible();
});
