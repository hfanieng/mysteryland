import { expect, test } from '@playwright/test';

test('Sugar zeigt das erste Eventfoto und überspringt den Flyer', async ({ page }) => {
  await page.goto('/artists/sugar/', { waitUntil: 'domcontentloaded' });

  const herdecke = page.locator('.gallery .glightbox').filter({ hasText: '10.11.2012 · Herdecke' });
  await expect(herdecke).toHaveCount(1);
  await expect(herdecke).toHaveAttribute('href', /2012-11-10_21-34-52/);
});

test('Broilers zeigt das Ultrabowl-Ticket mit Zeitangabe als Bildtitel', async ({ page }) => {
  await page.goto('/artists/broilers/', { waitUntil: 'domcontentloaded' });

  const gallery = page.locator('.gallery');
  const ultrabowl = gallery.getByRole('link', { name: /11\.07\.2026 · Düsseldorf/ });
  await expect(ultrabowl).toHaveCount(1);
  await expect(ultrabowl).toHaveAttribute('href', /2026-07-11_16-00-00/);

  const tours = page.getByRole('region', { name: 'Touren und Termine' });
  await expect(tours.getByRole('link', { name: /07\.08\.2027 Hamburg/ })).toBeVisible();
  await expect(tours.getByRole('link', { name: /24\.09\.2027 Dortmund/ })).toBeVisible();
});

test('Künstler-Inhaltsverzeichnis verlinkt Touren vom jüngsten zum ältesten Termin', async ({ page }) => {
  await page.goto('/artists/die-aerzte/', { waitUntil: 'domcontentloaded' });

  await expect(page.getByRole('heading', { name: 'die ärzte', level: 1 })).toBeVisible();
  await expect(page.locator('.event-fact dt')).toHaveText(['Gesehen', 'Kommende Events', 'Preis']);
  await expect(page.locator('.event-fact').filter({ hasText: 'Gesehen' })).toContainText(/\d+×$/);
  await expect(page.locator('.event-fact').filter({ hasText: 'Preis' })).toContainText(/\d,\d{2}\s€$/);
  await expect(page.locator('.gallery .glightbox').first()).toBeVisible();
  const dortmundTickets = page.locator('.gallery').getByRole('link', { name: /14\.04\.2027 · Dortmund/ });
  await expect(dortmundTickets).toHaveCount(1);
  await expect(dortmundTickets).toHaveAttribute('href', /2027-04-14_19-00-00/);
  await expect(page.getByRole('heading', { name: /^(Ticketgalerie|Top Artists|Top Venues)$/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Zu den Touren und Terminen/ })).toHaveCount(0);

  const toc = page.locator('starlight-toc').getByRole('navigation', { name: 'Auf dieser Seite' });
  const tourSection = toc.getByRole('link', { name: 'Touren und Termine', exact: true });
  await expect(tourSection).toBeVisible();
  const tourLinks = tourSection.locator('..').getByRole('list').getByRole('link').filter({ hasNotText: /^Weitere Auftritte$/ });
  const latestDates = await tourLinks.evaluateAll((links) => links.map((link) => {
    const heading = document.getElementById(decodeURIComponent((link as HTMLAnchorElement).hash.slice(1)));
    const dates = Array.from(heading?.parentElement?.querySelectorAll('time') ?? [], (time) => time.dateTime);
    return dates.sort().at(-1);
  }));
  expect(latestDates.length).toBeGreaterThan(1);
  expect(latestDates.every(Boolean)).toBe(true);
  expect(latestDates).toEqual([...latestDates].sort().reverse());

  const tour = tourLinks.first();
  const label = (await tour.innerText()).trim();
  const hash = await tour.getAttribute('href');
  await tour.click();
  expect(new URL(page.url()).hash).toBe(hash);
  await expect(page.getByRole('heading', { name: label, exact: true })).toBeInViewport();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/artists/die-aerzte/', { waitUntil: 'domcontentloaded' });
  const mobileToc = page.locator('mobile-starlight-toc');
  await mobileToc.locator('summary').click();
  await mobileToc.getByRole('link', { name: label, exact: true }).click();
  expect(new URL(page.url()).hash).toBe(hash);
  await expect(page.getByRole('heading', { name: label, exact: true })).toBeInViewport();
});
