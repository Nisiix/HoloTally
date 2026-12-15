import { expect, test, type Page } from '@playwright/test';
import { simulaApi } from './api.ts';

const SESSIONE = { session: { id: 's1' }, user: { id: 'u1', email: 'persona@example.com' } };

const CARTA_SEGUITA = {
  carta_id: 7,
  creato: '2026-12-01T10:00:00Z',
  soglia_differenza_pct: 20,
  carta: {
    id: 7, piattaforma: 'courtyard', chain: 'polygon', nome: 'Charizard', grader: 'PSA', voto: '10', certificato: '12345678',
    proprietario: '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359', valore_dichiarato_micro: 100_000_000, aggiornato: '2026-12-10T00:00:00Z',
  },
  ultima_vendita: { prezzo_micro: 120_000_000, data: '2026-12-05T00:00:00Z', piattaforma: 'courtyard', tipo: 'vendita' },
  differenza: {
    prezzi: [
      { piattaforma: 'collector_crypt', cartaId: 9, micro: 130_000_000, fonte: 'valore_dichiarato', il: '2026-12-09T00:00:00Z' },
      { piattaforma: 'courtyard', cartaId: 7, micro: 100_000_000, fonte: 'vendita', il: '2026-12-05T00:00:00Z' },
    ],
    minimoMicro: 100_000_000, massimoMicro: 130_000_000, differenzaMicro: 30_000_000, differenzaPct: 30,
  },
};

const PACK = { piattaforma: 'courtyard', pack_slug: 'base', creato: '2026-12-01T00:00:00Z', nome: 'Pack base', ultima_modifica: '2026-12-14T00:00:00Z' };

function piano(nome: 'free' | 'pro') {
  return {
    'GET /api/auth/get-session': SESSIONE,
    'GET /api/dati/piano': { piano: nome },
    'GET /api/dati/pro-attivo': { proAttivo: true },
    'GET /api/dati/abbonamento': null,
  };
}

async function nienteEsceDalloSchermo(page: Page) {
  const l = await page.evaluate(() => ({ pagina: document.documentElement.scrollWidth, finestra: window.innerWidth }));
  expect(l.pagina).toBeLessThanOrEqual(l.finestra);
}

test('Carte e pack seguiti (Pro): prezzi con la fonte, soglia dell\'avviso e link alle regole', async ({ page }) => {
  const richieste = await simulaApi(page, {
    ...piano('pro'),
    'GET /api/dati/carte-seguite': [CARTA_SEGUITA],
    'GET /api/dati/pack-seguiti': [PACK],
    'PUT /api/dati/carte-seguite/7': { stato: 200, corpo: null },
  });

  await page.goto('/app');
  await page.getByRole('navigation', { name: 'Sezioni del tuo account' }).getByRole('link', { name: 'Seguiti' }).click();
  await expect(page).toHaveURL(/\/app\/seguiti$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Carte e pack seguiti');

  const carta = page.locator('[data-test="carta-seguita"]');
  await expect(carta.getByRole('link', { name: 'Charizard' })).toHaveAttribute('href', '/carta/7');
  await expect(carta).toContainText('120,00 USDC su Courtyard il 5 dic 2026');
  await expect(carta.getByRole('row', { name: /Collector Crypt/ })).toContainText('Valore dichiarato al 9 dic 2026');
  await expect(carta.getByRole('row', { name: /Courtyard/ })).toContainText('Ultima vendita del 5 dic 2026');
  await expect(page.getByText('Gli annunci in vendita non vengono letti.')).toBeVisible();

  await carta.getByLabel('Soglia (%)').fill('35');
  await carta.getByRole('button', { name: 'Salva' }).click();
  await expect(page.getByText('Avviso aggiornato')).toBeVisible();
  const put = richieste.find((r) => r.method() === 'PUT');
  expect(put?.postDataJSON()).toEqual({ sogliaDifferenzaPct: 35 });

  await expect(page.locator('[data-test="pack-seguito"]').getByRole('link', { name: 'Vedi le regole' })).toHaveAttribute('href', '/regole#pack-courtyard-base');
  await nienteEsceDalloSchermo(page);
});

test('Carte e pack seguiti nel Free: avviso Pro, nessuna modifica della soglia', async ({ page }) => {
  await simulaApi(page, {
    ...piano('free'),
    'GET /api/dati/carte-seguite': [CARTA_SEGUITA],
    'GET /api/dati/pack-seguiti': [],
  });
  await page.goto('/app/seguiti');
  await expect(page.locator('[data-test="avviso-pro"]')).toContainText('incluso nel Pro');
  await expect(page.locator('[data-test="avviso-pro"]').getByRole('link', { name: 'Scopri il Pro' })).toHaveAttribute('href', '/piani');
  await expect(page.getByLabel('Soglia (%)')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Non seguire più: Charizard' })).toBeVisible();
});

test('Costo di ritiro (Pro): confronto in ordine fisso, "Tariffa non disponibile" senza numeri', async ({ page }) => {
  const richieste = await simulaApi(page, {
    ...piano('pro'),
    'GET /api/dati/tariffe-ritiro': [
      { id: 1, piattaforma: 'courtyard', paese: 'IT', spedizione_eur: 20, commissioni_eur: 5, sdoganamento_eur: 3, dazio_quota: 0, iva_quota: 0.22, origine_ue: false, fonte: 'https://courtyard.io', valido_dal: '2026-11-01' },
    ],
    'GET /api/dati/carte-ritiro': [],
    'GET /api/dati/ritiro/confronto': {
      valoreEur: 150,
      paese: 'IT',
      voci: [
        { piattaforma: 'collector_crypt', stato: 'tariffa_non_disponibile' },
        { piattaforma: 'courtyard', stato: 'disponibile', tariffa: { validoDal: '2026-11-01', fonte: 'https://courtyard.io' }, costo: { spedizioneEur: 20, commissioniEur: 5, sdoganamentoEur: 3, dazioEur: 0, ivaEur: 37.4, totaleEur: 65.4 } },
        { piattaforma: 'phygitals', stato: 'tariffa_non_disponibile' },
        { piattaforma: 'beezie', stato: 'tariffa_non_disponibile' },
      ],
    },
  });

  await page.goto('/ritiro');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Costo di ritiro in Italia');
  await expect(page.getByText('Nessuna carta salvata')).toBeVisible();
  await page.getByLabel('Valore della carta (€)').first().fill('150');
  await expect(page.getByRole('heading', { name: 'Costo totale del ritiro' })).toBeVisible();
  await page.getByRole('button', { name: 'Confronta', exact: true }).click();

  const confronto = page.locator('[data-test="confronto"]');
  const righe = confronto.locator('[data-test="voce-confronto"]');
  await expect(righe).toHaveCount(4);
  await expect(righe.locator('th')).toHaveText(['Collector Crypt', 'Courtyard', 'Phygitals', 'Beezie']);
  await expect(righe.nth(0)).toHaveText(/Tariffa non disponibile/);
  await expect(righe.nth(0)).not.toHaveText(/\d/);
  await expect(righe.nth(1)).toContainText('65,40');
  await expect(righe.nth(1)).toContainText('Fonte: courtyard.io');
  await expect(confronto).toContainText('non è una classifica');
  expect(richieste.some((r) => r.url().includes('/api/dati/ritiro/confronto?valoreEur=150&paese=IT'))).toBe(true);
  await nienteEsceDalloSchermo(page);
});

test('Costo di ritiro senza accesso: il calcolatore funziona e il confronto è un avviso Pro', async ({ page }) => {
  await simulaApi(page, {
    'GET /api/auth/get-session': null,
    'GET /api/dati/tariffe-ritiro': [
      { id: 1, piattaforma: 'courtyard', paese: 'IT', spedizione_eur: 20, commissioni_eur: 5, sdoganamento_eur: 3, dazio_quota: 0, iva_quota: 0.22, origine_ue: false, fonte: 'https://courtyard.io', valido_dal: '2026-11-01' },
    ],
  });
  await page.goto('/ritiro');
  await page.getByLabel('Valore della carta (€)').fill('100');
  await expect(page.getByRole('heading', { name: 'Costo totale del ritiro' })).toBeVisible();
  await expect(page.locator('[data-test="confronto"] [data-test="avviso-pro"]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confronta', exact: true })).toHaveCount(0);
  await expect(page.locator('[data-test="carte-salvate"]')).toHaveCount(0);
});

test('Account di test: "Pro di prova" accende le funzioni Pro solo per questo account, con il Pro spento', async ({ page }) => {
  const stato = { proForzato: false };
  const richieste = await simulaApi(page, {
    'GET /api/auth/get-session': SESSIONE,
    'GET /api/dati/piano': () => ({ piano: stato.proForzato ? 'pro' : 'free', accountTest: true, proForzato: stato.proForzato }),
    'GET /api/dati/pro-attivo': { proAttivo: false },
    'GET /api/dati/abbonamento': null,
    'GET /api/dati/preferenze': null,
    'GET /api/dati/carte-seguite': [],
    'GET /api/dati/pack-seguiti': [],
    'PUT /api/dati/account-test': (r: { postDataJSON(): { proForzato: boolean } }) => {
      stato.proForzato = r.postDataJSON().proForzato;
      return { proForzato: stato.proForzato };
    },
  });

  await page.goto('/app/impostazioni');
  await expect(page.getByRole('heading', { name: 'Account di test' })).toBeVisible();
  await expect(page.getByText('Il Pro non è ancora disponibile')).toBeVisible();
  const interruttore = page.getByRole('switch', { name: 'Pro di prova' });
  await expect(interruttore).not.toBeChecked();
  await interruttore.click();
  await expect(page.getByText('Pro di prova attivato')).toBeVisible();
  await expect(interruttore).toBeChecked();
  expect(richieste.find((r) => r.method() === 'PUT')?.postDataJSON()).toEqual({ proForzato: true });
  await expect(page.getByText('Funzioni Pro attive su questo account di test')).toBeVisible();

  await page.getByRole('navigation', { name: 'Sezioni del tuo account' }).getByRole('link', { name: 'Seguiti' }).click();
  await expect(page).toHaveURL(/\/app\/seguiti$/);
  await expect(page.getByText('Non segui ancora carte o pack')).toBeVisible();
  await expect(page.locator('[data-test="avviso-pro"]')).toHaveCount(0);
  await nienteEsceDalloSchermo(page);
});

test('Impostazioni di un utente normale: nessuna sezione Account di test', async ({ page }) => {
  await simulaApi(page, { ...piano('free'), 'GET /api/dati/preferenze': null });
  await page.goto('/app/impostazioni');
  await expect(page.getByRole('heading', { name: 'Piano' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Account di test' })).toHaveCount(0);
  await expect(page.getByRole('switch', { name: 'Pro di prova' })).toHaveCount(0);
});
