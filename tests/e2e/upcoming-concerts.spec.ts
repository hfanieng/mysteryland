import { expect, test } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listMdxFiles, readFrontmatter } from '../../scripts/lib/frontmatter.ts';
import { upcomingEvents } from '../../src/lib/upcoming-events.ts';

test('Startseiten-Slider entspricht automatisch den geplanten zukünftigen Events', async ({ page }) => {
  const root = fileURLToPath(new URL('../../src/content/docs/events/', import.meta.url));
  const events = listMdxFiles(root).map(filePath => {
    const file = path.relative(root, filePath);
    const data = readFrontmatter(filePath)!.data;
    return { id: `events/${file.replaceAll('\\', '/').replace(/\.mdx$/, '')}`, data: { ...data, pubDate: data.pubDate ? new Date(data.pubDate) : undefined } };
  });
  const expected = upcomingEvents(events).map(event => `/${event.id}/`);
  await page.goto('/');
  const slides = page.getByRole('region', { name: 'Konzerttickets' }).locator('.ticket-slider__slide');
  const last = page.locator('main p').filter({ hasText: 'Der derzeit letzte geplante Termin' }).getByRole('link');
  if (expected.length) await expect(last).toHaveAttribute('href', expected.at(-1)!);
  else await expect(last).toHaveCount(0);
  await expect(slides).toHaveCount(expected.length);
  expect(await slides.evaluateAll(items => items.map(item => item.getAttribute('href')))).toEqual(expected);
  for (const image of await slides.locator('img').all()) {
    await image.scrollIntoViewIfNeeded();
    await expect(image).toHaveJSProperty('complete', true);
    expect(await image.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  }
});
