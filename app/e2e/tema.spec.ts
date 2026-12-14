import { expect, test } from '@playwright/test';

test('il pulsante del tema passa allo scuro e ricorda la scelta', async ({ page }) => {
  await page.goto('/');
  const html = page.locator('html');
  await expect(html).not.toHaveAttribute('data-theme', /.+/);
  const sfondoChiaro = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);

  const pulsante = page.locator('[data-test="pulsante-tema"]');
  await expect(pulsante).toHaveAttribute('aria-label', 'Passa al tema scuro');
  await pulsante.click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(pulsante).toHaveAttribute('aria-label', 'Passa al tema chiaro');
  const sfondoScuro = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(sfondoScuro).not.toBe(sfondoChiaro);

  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'dark');
});

test.describe('senza scelta segue il sistema', () => {
  test.use({ colorScheme: 'dark' });
  test('con il sistema scuro il pulsante propone il chiaro', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('[data-test="pulsante-tema"]')).toHaveAttribute('aria-label', 'Passa al tema chiaro');
  });
});
