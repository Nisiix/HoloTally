import { expect, test } from '@playwright/test';

test('dalla landing si apre la Guida', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tutti i tuoi pack digitali, in un solo posto');
  await expect(page.getByText('Esempio', { exact: true })).toBeVisible();
  await expect(page.locator('footer')).toContainText('800 558 822');

  await page.locator('header [data-test="link-guida"]').click();
  await expect(page).toHaveURL(/\/guida$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Guida');
  await expect(page.locator('#indirizzi')).toContainText('Courtyard');
});

test('nessun contenuto esce dallo schermo', async ({ page }) => {
  for (const percorso of ['/', '/guida', '/piani', '/prova', '/accedi']) {
    await page.goto(percorso);
    await page.waitForLoadState('networkidle');
    const larghezze = await page.evaluate(() => ({ pagina: document.documentElement.scrollWidth, finestra: window.innerWidth }));
    expect(larghezze.pagina, percorso).toBeLessThanOrEqual(larghezze.finestra);
  }
});

test('le aree riservate chiedono l\'accesso', async ({ page }) => {
  await page.goto('/app/wallet');
  await expect(page).toHaveURL(/\/accedi\?dopo=/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Accedi');
});
