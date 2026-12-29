import { test, expect, type Page, type Route } from '@playwright/test';

const first = '2026-07-17';
const second = '2026-07-25';
const info = { lead: '', hashtags: [], images: [], selected: [], draft: null, changedSources: {} };

async function openEditor(page: Page, handleDraft: (route: Route) => Promise<void>) {
  // Exercise the shipped console without touching the user's drafts or media.
  await page.route('**/__social/**', async route => {
    const name = new URL(route.request().url()).pathname.slice('/__social/'.length);
    if (name === 'draft') return handleDraft(route);
    if (name === 'events') {
      return route.fulfill({ json: [first, second].map(date => ({ date, title: date })) });
    }
    return route.continue();
  });
  await page.goto('/__social/');
}

test('saving one channel preserves the other editor and advances its revision', async ({ page }) => {
  const post = { text: 'Original', account: '', visibility: '', media: [], approval: null, publication: null };
  const draft = { url: '/events/', revision: '1', posts: { facebook: { ...post }, instagram: { ...post } } };
  const writes: object[] = [];
  await openEditor(page, async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { ...info, draft } });
    const body = route.request().postDataJSON();
    writes.push(body);
    draft.posts[body.platform as keyof typeof draft.posts].text = body.text;
    draft.revision = String(writes.length + 1);
    await route.fulfill({ json: draft });
  });
  const facebook = page.getByRole('region', { name: 'Facebook' });
  const instagram = page.getByRole('region', { name: 'Instagram' });
  const text = instagram.getByLabel('Beitrag inklusive Hashtags und Links');
  const receipt = instagram.getByLabel('Nach Veröffentlichung', { exact: false });
  await text.fill('Instagram in Arbeit');
  await receipt.fill('Beleg in Arbeit');
  const account = facebook.getByRole('button', { name: 'Zielprofil / Konto' });
  await account.click();
  await page.getByRole('searchbox', { name: 'Auswahl filtern' }).fill('Mysteryland1909');
  await page.getByRole('option', { name: 'Mysteryland1909 · Page' }).click();
  await facebook.getByLabel('Beitrag inklusive Hashtags und Links').fill('Facebook fertig');
  await facebook.getByRole('button', { name: 'Änderungen speichern' }).click();
  await expect(page.locator('#load')).toBeEnabled();
  await expect(text).toHaveValue('Instagram in Arbeit');
  await expect(receipt).toHaveValue('Beleg in Arbeit');
  await instagram.getByRole('button', { name: 'Änderungen speichern' }).click();
  await expect(page.locator('#load')).toBeEnabled();
  expect(writes).toEqual([
    expect.objectContaining({ platform: 'facebook', revision: '1', text: 'Facebook fertig', account: 'https://www.facebook.com/Mysteryland1909' }),
    expect.objectContaining({ platform: 'instagram', revision: '2', text: 'Instagram in Arbeit' }),
  ]);
});

test('a failed switch blocks generation until the selected event loads successfully', async ({ page }) => {
  let fail = true;
  const writes: object[] = [];
  await openEditor(page, async route => {
    const date = new URL(route.request().url()).searchParams.get('date');
    if (route.request().method() === 'POST') {
      writes.push({ date, lead: route.request().postDataJSON().lead });
      return route.fulfill({ json: { url: '/events/', revision: '1', posts: {} } });
    }
    if (date === second && fail) return route.fulfill({ status: 500, json: { error: 'Ladefehler' } });
    await route.fulfill({ json: { ...info, lead: date } });
  });
  await expect(page.locator('#lead')).toHaveValue(first);
  await page.getByRole('button', { name: 'Event', exact: true }).click();
  await page.getByRole('option', { name: `${second} · ${second}` }).click();
  await expect(page.getByRole('status')).toHaveText('Ladefehler');
  await expect(page.locator('#generator')).toBeHidden();
  await expect(page.locator('#generate')).toBeDisabled();
  expect(writes).toEqual([]);
  fail = false;
  await page.locator('#load').click();
  await expect(page.locator('#lead')).toHaveValue(second);
  await page.locator('#generate').click();
  await expect(page.locator('#generator')).toBeHidden();
  expect(writes).toEqual([{ date: second, lead: second }]);
});

test('story keeps individual captions and tags when reordered and hides outdated downloads', async ({ page }) => {
  let story = null as object | null;
  await openEditor(page, async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { ...info, images: ['a.jpg', 'b.jpg'], story } });
    const body = route.request().postDataJSON();
    expect(body.action).toBe('story');
    expect(body.cards).toEqual([
      { image: 'b.jpg', text: 'Heute', hashtags: ['#Live', '#Rock'] },
      { image: 'a.jpg', text: 'Gestern', hashtags: ['#Band'] },
    ]);
    story = { ...body, revision: '1', media: ['01.jpg', '02.jpg'] };
    await route.fulfill({ json: story });
  });
  const panel = page.locator('#story');
  await panel.locator('summary').click();
  await panel.getByLabel('Story-Text').fill('Gestern');
  await panel.getByLabel('Hashtags').fill('#Band');
  await panel.getByText('Bild hinzufügen').click();
  const secondCard = panel.getByRole('group', { name: 'Bild 2' });
  await secondCard.getByLabel('Story-Text').fill('Heute');
  await secondCard.getByLabel('Hashtags').fill('#Live #Rock');
  await secondCard.getByText('Nach oben').click();
  await panel.getByText('Story speichern und JPEGs erzeugen').click();
  const downloads = panel.getByRole('link', { name: 'JPEG herunterladen' });
  await expect(downloads).toHaveCount(2);
  await page.getByText('Entwurf laden').click();
  await panel.locator('summary').click();
  await expect(panel.getByLabel('Story-Text').first()).toHaveValue('Heute');
  await expect(downloads.first()).toHaveAttribute('href', '/__social/media?file=01.jpg');
  await panel.getByLabel('Story-Text').first().fill('Neu');
  await expect(downloads).toHaveCount(0);
});

test('Rückblick verlangt eine bewusste Auswahl bei mehr als zehn Fotos und schützt begonnene Storys', async ({ page }) => {
  const images = Array.from({ length: 11 }, (_, i) => 'foto-' + i + '.jpg');
  await page.addInitScript(({ date, names }) => {
    localStorage.setItem('mysteryland:recap:' + date, JSON.stringify([...names, 'entfernt.jpg']));
  }, { date: first, names: images });
  await page.route('**/__media-import/image?*', route => route.fulfill({ status: 204 }));
  await page.route('**/__media-import/gallery?*', route => route.fulfill({ json: {
    changed: false, items: images.map(filename => ({ filename, alt: 'Live' })),
  } }));
  await openEditor(page, async route => {
    expect(route.request().method()).toBe('GET');
    await route.fulfill({ json: { ...info, story: null, images } });
  });
  await page.goto('/__social/?date=' + first + '&phase=after&story=1');
  await expect(page.locator('#recap-count')).toContainText('11 von maximal 10');
  await expect(page.locator('#generate')).toBeDisabled();
  await expect(page.locator('#recap-to-story')).toBeDisabled();
  await page.getByRole('checkbox').first().uncheck();
  await expect(page.locator('#generate')).toBeEnabled();
  await expect(page.locator('#recap-to-story')).toBeEnabled();
  await page.getByLabel('Story-Text').fill('Meine Zugabe');
  await expect(page.locator('#recap-to-story')).toBeHidden();
  await page.locator('#recap-clear').click();
  await expect(page.getByLabel('Story-Text')).toHaveValue('Meine Zugabe');
  await expect(page.locator('#generate')).toBeDisabled();
});

test('Story behält das gespeicherte JPEG bis zum ausdrücklichen Motivwechsel', async ({ page }) => {
  const story = { cards: [{ image: 'a.jpg', text: 'Plakat', hashtags: [] }], revision: '1', media: ['alt.jpg'] };
  const writes: unknown[] = [];
  await page.route('**/__media-import/image?*', route => route.fulfill({
    contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>',
  }));
  await openEditor(page, async route => {
    if (route.request().method() === 'GET') return route.fulfill({
      json: { ...info, images: ['a.jpg'], story, changedSources: { 'a.jpg': 'neu' } },
    });
    writes.push(route.request().postDataJSON().confirmed);
    await route.fulfill({ json: { ...story, revision: '2', media: ['neu.jpg'] } });
  });
  const panel = page.locator('#story');
  await panel.locator('summary').click();
  const save = panel.locator('#story-save');
  await expect(save).toBeDisabled();
  await expect(panel.getByText('JPEG herunterladen')).toHaveAttribute('href', '/__social/media?file=alt.jpg');
  await panel.getByLabel('Story-Text').fill('Neuer Text');
  await expect(save).toBeDisabled();
  await panel.getByText('Aktuelles Motiv übernehmen').click();
  await expect(save).toBeEnabled();
  expect(writes).toEqual([]);
  await save.click();
  await expect(panel.getByText('JPEG herunterladen')).toHaveAttribute('href', '/__social/media?file=neu.jpg');
  expect(writes).toEqual([{ 'a.jpg': 'neu' }]);
});

test('Alte Middleware ohne Bildprüfung darf gespeicherte Storys nicht überschreiben', async ({ page }) => {
  await openEditor(page, route => route.fulfill({ json: {
    ...info, changedSources: undefined, images: ['a.jpg'],
    story: { cards: [{ image: 'a.jpg', text: 'Plakat', hashtags: [] }], revision: '1', media: ['alt.jpg'] },
  } }));
  const panel = page.locator('#story');
  await panel.locator('summary').click();
  await expect(panel.locator('#story-restart')).toBeVisible();
  await expect(panel.locator('#story-save')).toBeDisabled();
});
