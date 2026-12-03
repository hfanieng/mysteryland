import { expect, test } from '@playwright/test';

test('keeps the capture time on photo tiles and shows full details in the lightbox', async ({ page }) => {
  await page.goto('/events/2026/2026-06-03/');

  const gallery = page.locator('.gallery').filter({ hasText: '111,00 €' });
  await expect(gallery.getByText('111,00 €', { exact: true })).toBeVisible();
  await expect(gallery.getByText('21:03', { exact: true })).toBeVisible();
  await expect(gallery.getByText('Apple iPhone 13')).toHaveCount(0);
  await expect(gallery.getByText('Heiko Fanieng')).toHaveCount(0);

  const photo = gallery.getByRole('link', { name: 'Bühne', exact: true }).first();
  await photo.click();

  const description = page.locator('.glightbox-container .gslide.current .gslide-desc');
  await expect(description.getByText('Apple iPhone 13')).toBeVisible();
  await expect(description.getByText('21:03')).toBeVisible();
  await expect(description.getByRole('link', { name: /Heiko Fanieng · © 2026/ })).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(description).toHaveCount(0);
  await expect(gallery.getByText('21:03', { exact: true })).toBeVisible();
  await expect(gallery.getByText('Apple iPhone 13')).toHaveCount(0);
});
