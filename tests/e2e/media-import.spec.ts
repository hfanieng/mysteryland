import { test, expect } from '@playwright/test';

test('Bildimport bestätigt nur markierte Bilder des gewählten Events', async ({ page }) => {
  const date = '2026-12-25';
  const other = '2026-12-26';
  const events = [{ date, title: 'Broilers' }, { date: other, title: 'Anderes Event' }];
  const files = ['Konzert.jpg', 'Zugabe.jpg', 'Ticket.jpg', 'Anderes.jpg'].map((name, i) => ({
    name, target: '2026/12/25/test.jpg', metadata: [], event: { date: i === 3 ? other : date },
    reason: i === 2 ? 'Zieldatei bereits vorhanden.' : undefined,
  }));
  const sent: unknown[] = [];
  await page.route('**/__media-import/image?*', route => route.fulfill({ status: 204 }));
  await page.route('**/__media-import/preview', route => route.fulfill({
    json: { events, revision: 'v1', files: sent.length ? files.slice(1) : files,
      galleries: [{ date, images: [{ name: 'Konzert.jpg' }] }] },
  }));
  await page.route('**/__media-import/import', route => {
    sent.push([route.request().headers()['x-import-revision'], route.request().postDataJSON()]);
    return route.fulfill({ json: { imported: [{ name: files[0].name, target: '2026/12/25/test.jpg' }], skipped: [] } });
  });
  await page.goto('/__media-import/');
  const event = page.getByRole('button', { name: 'Event', exact: true });
  const search = page.getByRole('searchbox', { name: 'Auswahl filtern' });
  async function chooseEvent(query: string) {
    await event.click();
    await expect(search).toBeFocused();
    await search.fill(query);
    await expect(page.getByRole('option')).toHaveCount(1);
    await page.getByRole('option', { name: query }).click();
    await expect(event).toContainText(query);
  }
  const submit = page.locator('#import');
  const photo = page.getByLabel('Konzert.jpg');
  const all = page.getByRole('checkbox', { name: 'Alle importierbaren Bilder auswählen' });
  await expect(all).toBeDisabled();
  await expect(photo).toBeDisabled();
  await chooseEvent('Broilers');
  await expect(page.getByLabel('Ticket.jpg')).toBeDisabled();
  await expect(page.getByLabel('Anderes.jpg')).toBeDisabled();
  await expect(page.locator('header ~ #gallery-preview:has(~ #conflicts)')).toBeVisible();
  await all.check();
  await expect(photo).toBeChecked();
  await expect(page.getByLabel('Zugabe.jpg')).toBeChecked();
  await expect(page.getByLabel('Ticket.jpg')).not.toBeChecked();
  await expect(page.getByLabel('Anderes.jpg')).not.toBeChecked();
  await expect(submit).toHaveText('2 Bilder importieren');
  await all.uncheck();
  await expect(submit).toBeDisabled();
  await photo.check();
  await expect(all).toHaveJSProperty('indeterminate', true);
  await chooseEvent('Anderes Event');
  await expect(all).toHaveJSProperty('indeterminate', false);
  await expect(all).not.toBeChecked();
  await expect(photo).not.toBeChecked();
  await expect(submit).toBeDisabled();
  await chooseEvent('25.12.2026');
  await photo.check();
  await submit.click();
  const review = page.getByRole('dialog', { name: 'Bildübernahme prüfen' });
  await expect(review.getByRole('listitem')).toContainText('Konzert.jpg');
  await expect(review.getByRole('button', { name: 'Abbrechen' })).toBeFocused();
  await review.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(review).not.toBeVisible();
  await expect(photo).toBeChecked();
  expect(sent).toEqual([]);
  await submit.click();
  await review.getByRole('button', { name: '1 Bild übernehmen' }).click();
  await expect(page.locator('#notice')).toContainText('Importiert: 1. In der Inbox verblieben: 3.');
  expect(sent).toEqual([['v1', { date, names: ['Konzert.jpg'] }]]);
  await expect(submit).toBeDisabled();
});

test('Konflikte vergleichen, Reihenfolge prüfen und ohne Import abbrechen', async ({ page }) => {
  const date = '2026-12-25';
  const slot = (time: string) => '2026/12/25/' + date + '_' + time + '.jpg';
  const files = ['Plakat.jpeg', 'Ticket.jpeg', 'Einladung.jpeg'].map((name, i) => ({
    name, metadata: [], event: { date }, reason: 'Belegt',
    target: slot(i === 1 ? '19-00-00' : '00-00-00'),
    conflict: { existing: true, replacements: [{ target: slot(i === 1 ? '19-00-00' : '00-00-00') }], slots: i === 1 ? [slot('19-00-00')] : [slot('00-00-00'), slot('00-00-01')] },
  }));
  let writes = 0;
  await page.route('**/__media-import/import', route => { writes++; return route.abort(); });
  await page.route('**/__media-import/image?*', route => route.fulfill({ status: 204 }));
  await page.route('**/__media-import/preview', route => route.fulfill({
    json: { events: [{ date, title: 'Broilers' }], revision: 'v1', files, galleries: [] },
  }));
  await page.goto('/__media-import/');
  await page.getByRole('button', { name: 'Event', exact: true }).click();
  await page.getByRole('option', { name: /Broilers/ }).click();
  const resolve = page.locator('#resolve');
  await expect(resolve).toBeDisabled();
  const card = (name: string) => page.getByRole('group', { name });
  await card('Einladung.jpeg').getByLabel('Bestand ersetzen').check();
  await card('Plakat.jpeg').getByLabel('Bestand ersetzen').check();
  await expect(resolve).toBeDisabled();
  await card('Plakat.jpeg').getByLabel('Davor einfügen').check();
  await card('Ticket.jpeg').getByLabel('Bestand ersetzen').check();
  await expect(page.locator('#order li')).toContainText([
    '00-00-00.jpg · Plakat.jpeg', '00-00-01.jpg · Einladung.jpeg', '19-00-00.jpg · Ticket.jpeg',
  ]);
  await resolve.click();
  const review = page.getByRole('dialog', { name: 'Bildübernahme prüfen' });
  await expect(review.getByRole('listitem')).toContainText([
    /Davor einfügen.*Plakat.*00-00-00/, /Bestand ersetzen.*Einladung.*00-00-01/, /Bestand ersetzen.*Ticket.*19-00-00/,
  ]);
  await expect(review.getByRole('button', { name: '3 Bilder übernehmen' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(review).not.toBeVisible();
  await expect(resolve).toBeEnabled();
  await expect(card('Ticket.jpeg').getByLabel('Bestand ersetzen')).toBeChecked();
  expect(writes).toBe(0);
});

test('Eventgalerie bei leerer Inbox prüfen, abbrechen und erst nach Bestätigung speichern', async ({ page }) => {
  const date = '2026-12-25';
  const writes: string[] = [];
  await page.route('**/__media-import/preview', route => route.fulfill({
    json: { events: [{ date, title: 'Broilers', hasPage: true }], revision: 'v1', files: [], galleries: [] },
  }));
  await page.route('**/__media-import/image?*', route => route.fulfill({ status: 204 }));
  await page.route('**/__media-import/gallery?*', route => {
    const req = route.request();
    if (req.method() === 'POST') writes.push(req.headers()['x-gallery-revision']);
    return route.fulfill({ json: {
      eventFile: date + '.mdx', revision: 'gallery-v1', changed: !writes.length, imageCount: 2,
      newImports: ['import plakat'], before: 'Bisher', after: 'Danach',
      items: [{ filename: 'plakat.jpg', alt: 'Plakat', added: !writes.length },
        { filename: 'foto.jpg', alt: 'Bühne', credit: { creator: 'Fotograf' } }],
    } });
  });
  await page.goto('/__media-import/?date=' + date);
  const open = page.getByRole('button', { name: 'Galerieabgleich prüfen' });
  const dialog = page.getByRole('dialog', { name: 'Galerieabgleich prüfen' });
  await open.click();
  await expect(dialog.getByRole('listitem')).toContainText(['Neu · Plakat', 'Fotograf']);
  await dialog.locator('summary').click();
  await expect(dialog.locator('#sync-after')).toHaveText('Danach');
  await dialog.getByText('Abbrechen').click();
  expect(writes).toEqual([]);
  await open.click();
  await dialog.getByText('Galerie übernehmen').click();
  await expect(page.locator('#sync-status')).toContainText('gespeichert');
  expect(writes).toEqual(['gallery-v1']);
  await expect(page.locator('#local-event')).toHaveAttribute('href', '/events/2026/2026-12-25/');
  await open.click();
  await expect(dialog).toContainText('bereits aktuell');
  await expect(dialog.locator('#sync-confirm')).toBeHidden();
});

test('Bei gleicher Aufnahmezeit wird die Einladung ausdrücklich statt des Plakats gewählt', async ({ page }) => {
  const date = '2026-12-25';
  const base = '2026/12/25/' + date + '_00-00-0';
  const target = base + '0.jpg';
  const shifted = base + '1.jpg';
  const name = 'Einladung.jpeg';
  const replacements = [{ target, motif: 'Plakat' }, { target: shifted, motif: 'Einladung' }];
  const sent: unknown[] = [];
  await page.route('**/__media-import/image?*', route => route.fulfill({ status: 204 }));
  await page.route('**/__media-import/preview', route => route.fulfill({ json: {
    revision: 'v2', events: [{ date, title: 'Broilers', hasPage: true }], galleries: [],
    files: sent.length ? [] : [{ name, target, metadata: [], reason: 'Belegt', event: { date },
      conflict: { existing: true, slots: [target, base + '2.jpg'], replacements } }],
  } }));
  await page.route('**/__media-import/import', route => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({ json: { imported: [{ name, target: shifted }], skipped: [] } });
  });
  await page.goto('/__media-import/?date=' + date);
  const resolve = page.locator('#resolve');
  await expect(resolve).toBeDisabled();
  await expect(page.getByRole('radio', { name: /Bestand ersetzen · Plakat/ })).not.toBeChecked();
  await page.getByRole('radio', { name: /Bestand ersetzen · Einladung/ }).check();
  await expect(page.locator('#order')).toContainText('00-00-01.jpg');
  await resolve.click();
  const review = page.getByRole('dialog', { name: 'Bildübernahme prüfen' });
  await expect(review).toContainText('Bisher · ' + date + '_00-00-01.jpg');
  await expect(review.locator('img')).toHaveCount(2);
  expect(sent).toEqual([]);
  await review.getByRole('button', { name: '1 Bild übernehmen' }).click();
  await expect(page.locator('#notice')).toContainText('Importiert: 1');
  expect(sent).toEqual([{ date, decisions: [{ name, action: 'replace', original: shifted }] }]);
});

test('Website erst nach Prüfung, passendem Deployment und manueller Sichtkontrolle bestätigen', async ({ page }) => {
  const date = '2026-12-25';
  const actions: string[] = [];
  let deployed = false;
  let verified = false;
  await page.route('**/__media-import/preview', route => route.fulfill({ json: {
    events: [{ date, title: 'Broilers', hasPage: true }], revision: 'v', files: [], galleries: [],
  } }));
  await page.route('**/__media-import/website?*', route => {
    const req = route.request();
    const action = new URL(req.url()).searchParams.get('action')!;
    actions.push(action);
    if (action === 'verify') verified = true;
    if (action === 'confirm') expect(req.headers()['x-live-review']).toBe('proof');
    return route.fulfill({ json: {
      imageCount: 3, check: { status: verified ? 'passed' : 'none' },
      remote: ['deployment', 'confirm'].includes(action) ? { status: deployed ? 'matching' : 'different' } : undefined,
      key: deployed && verified ? 'proof' : undefined,
      confirmedAt: action === 'confirm' ? '2026-12-25T18:00:00Z' : undefined,
    } });
  });
  await page.context().route('https://mysteryland.biz/**', route => route.fulfill({ body: 'Testgalerie' }));
  await page.goto('/__media-import/?date=' + date);
  const announcement = page.locator('#announcement-link');
  await expect(announcement).toBeHidden();
  await expect(page.locator('#recap-link')).toBeHidden();
  await expect(page.locator('#recap-story-link')).toBeHidden();
  const live = page.locator('#website-live');
  const confirm = page.locator('#website-confirm');
  await page.locator('#website-verify').click();
  await expect(page.locator('#website-local-status')).toContainText('bestanden');
  await expect(confirm).toBeDisabled();
  await page.locator('#website-deploy').click();
  await expect(page.locator('#website-remote-status')).toContainText('weichen');
  await expect(live).toBeHidden();
  deployed = true;
  await page.locator('#website-deploy').click();
  await expect(live).toBeVisible();
  await expect(live).toHaveAttribute('href', 'https://mysteryland.biz/events/2026/2026-12-25/#galerie');
  await expect(confirm).toBeDisabled();
  const popup = page.waitForEvent('popup');
  await live.click();
  await (await popup).close();
  await page.context().route('**/__social/draft?*', route => {
    expect(route.request().method()).toBe('GET');
    return route.fulfill({ json: { draft: null, lead: '', hashtags: [], selected: [],
      images: [date + '_00-00-00.jpg', date + '_00-00-01.jpg'] } });
  });
  await page.context().route('**/__media-import/gallery?*', route => route.fulfill({ json: {
    changed: false, items: [{ filename: date + '_00-00-00.jpg', alt: 'Plakat · Broilers' },
      { filename: date + '_00-00-01.jpg', alt: 'Einladung' }],
  } }));
  await confirm.click();
  await expect(page.locator('#website-live-status')).toContainText('Manuell bestätigt');
  await expect(confirm).toBeDisabled();
  await expect(announcement).toHaveAttribute('href', '/__social/?date=2026-12-25&phase=before');
  await expect(announcement).toBeVisible();
  expect(actions).toEqual(['status', 'verify', 'deployment', 'deployment', 'confirm']);
  const next = page.waitForEvent('popup');
  await announcement.click();
  const social = await next;
  await expect(social.getByRole('button', { name: 'Event', exact: true })).toContainText('Broilers');
  await expect(social.getByRole('button', { name: 'Phase', exact: true })).toContainText('Vor dem Event');
  await expect(social.locator('#preparation a')).toHaveAttribute('href', 'https://mysteryland.biz/events/2026/2026-12-25/');
  await expect(social.getByLabel(/Plakat · Broilers/)).toBeChecked();
  await expect(social.getByLabel(/Einladung/)).not.toBeChecked();
  await expect(social.locator('#images img')).toHaveCount(2);
});

test('Ankündigung und Rückblick zeigen getrennte Kanalstände und öffnen gespeicherte Entwürfe ohne Schreibzugriff', async ({ page }) => {
  const date = '2026-12-25';
  const post = { text: 'Mein Text', account: '', visibility: '', media: [] };
  const draft = { url: 'https://mysteryland.biz/events/2026/2026-12-25/', posts: {
    instagram: post, facebook: { ...post, approval: {} }, whatsapp: { ...post, publication: { receipt: 'Status' } },
  } };
  await page.route('**/__media-import/preview', route => route.fulfill({ json: {
    events: [{ date, title: 'Broilers', hasPage: true }], revision: 'v', files: [], galleries: [],
  } }));
  await page.route('**/__media-import/website?*', route => route.fulfill({ json: {
    check: { status: 'passed' }, remote: { status: 'matching' }, confirmedAt: '2026-12-25T18:00:00Z',
  } }));
  await page.context().route('**/__social/draft?*', route => {
    expect(route.request().method()).toBe('GET');
    const phase = new URL(route.request().url()).searchParams.get('phase');
    const saved = phase === 'before' ? draft : { ...draft, posts: { instagram: { ...post, text: 'Mein Rückblick' } } };
    const story = phase === 'after' ? {
      cards: [{ image: 'foto.jpg', text: 'Zugabe!', hashtags: ['#Live'] }], media: ['01.jpg'], revision: 'v1',
    } : null;
    return route.fulfill({ json: { draft: saved, story, hashtags: [], lead: '', images: ['foto.jpg'], selected: [] } });
  });
  await page.goto('/__media-import/?date=' + date);
  await expect(page.locator('#announcement-channels li')).toHaveText([
    'Instagram · Entwurf', 'Facebook · Freigegeben', 'WhatsApp-Status · Veröffentlicht',
  ]);
  const next = page.waitForEvent('popup');
  await page.locator('#announcement-link').click();
  const social = await next;
  await expect(social.locator('#posts textarea').first()).toHaveValue('Mein Text');
  await expect(social.locator('#generator')).toBeHidden();
  await social.close();
  await expect(page.locator('#recap-channels li')).toHaveText([
    'Instagram · Entwurf', 'Facebook · Noch kein Entwurf', 'WhatsApp-Status · Noch kein Entwurf',
  ]);
  const popup = page.waitForEvent('popup');
  await expect(page.locator('#recap-story-status')).toContainText('Lokal gespeichert');
  await expect(page.locator('#recap-link')).toHaveAttribute('href', '/__social/?date=' + date + '&phase=after');
  await page.locator('#recap-story-link').click();
  const recap = await popup;
  await expect(recap.locator('#story')).toHaveAttribute('open', '');
  await expect(recap.getByLabel('Story-Text')).toHaveValue('Zugabe!');
  await expect(recap.locator('#recap-to-story')).toBeHidden();
  await expect(recap.locator('#posts textarea').first()).toHaveValue('Mein Rückblick');
  await expect(recap.locator('#generator')).toBeHidden();
});

test('Rückblick schlägt nur erfolgreich importierte Fotos unter dem endgültigen Namen vor', async ({ page }) => {
  const date = '2026-12-25';
  const images = ['00-00-00', '19-00-00', '21-30-01'].map(time => date + '_' + time + '.jpg');
  const files = ['Ticket.jpg', 'Konzert.jpg'].map((name, i) => ({
    name, target: '2026/12/25/' + images[i + 1], isPhoto: i === 1, isTicket: i === 0, metadata: [], event: { date },
  }));
  let imported = false;
  await page.route('**/__media-import/preview', route => route.fulfill({ json: {
    events: [{ date, title: 'Broilers', hasPage: true }], revision: 'v', files: imported ? [] : files, galleries: [],
  } }));
  await page.context().route('**/__media-import/image?*', route => route.fulfill({ status: 204 }));
  await page.route('**/__media-import/import', route => {
    imported = true;
    return route.fulfill({ json: { imported: files, skipped: [] } });
  });
  await page.route('**/__media-import/website?*', route => route.fulfill({ json: {
    check: { status: 'passed' }, remote: { status: 'matching' }, confirmedAt: imported ? '2026-12-25T22:00:00Z' : undefined,
  } }));
  await page.context().route('**/__social/draft?*', route => route.fulfill({ json: {
    images, draft: null, story: null, changedSources: {}, lead: '', hashtags: [], selected: [],
  } }));
  await page.context().route('**/__media-import/gallery?*', route => route.fulfill({ json: {
    changed: false, items: images.map((filename, i) => ({ filename, alt: ['Plakat', 'Ticket', 'Konzertfoto'][i] })),
  } }));
  await page.goto('/__media-import/?date=' + date);
  await page.getByLabel('Konzert.jpg').check();
  await page.getByLabel('Ticket.jpg').check();
  await page.locator('#import').click();
  await page.getByRole('button', { name: '2 Bilder übernehmen' }).click();
  await expect(page.locator('#notice')).toContainText('Importiert: 2');
  await page.reload();
  const next = page.waitForEvent('popup');
  await page.locator('#recap-link').click();
  const social = await next;
  await expect(social.getByRole('button', { name: 'Phase', exact: true })).toContainText('Nach dem Event');
  await expect(social.locator('#event')).toHaveValue(date);
  await expect(social.locator('#images input:checked')).toHaveCount(1);
  await expect(social.getByRole('checkbox', { name: /Konzertfoto/ })).toBeChecked();
  await expect(social.locator('#lead')).toHaveValue('');
  await expect(social.locator('#recap-count')).toContainText('1 von maximal 10');
  await expect(social.locator('#story-cards select')).toHaveValue(images[2]);
  await social.locator('#recap-clear').click();
  await expect(social.locator('#generate')).toBeDisabled();
  await social.locator('#recap-reset').click();
  await expect(social.locator('#generate')).toBeEnabled();
  await social.getByRole('checkbox', { name: /Ticket ·/ }).check();
  await social.locator('#recap-to-story').click();
  await expect(social.locator('#story-cards select')).toHaveCount(2);
  await expect(social.locator('#story-cards select').first()).toHaveValue(images[1]);
  await expect(social.locator('#story-cards select').last()).toHaveValue(images[2]);
  await expect(social.getByLabel('Story-Text').first()).toHaveValue('');
  await expect(social.locator('#recap-to-story')).toBeHidden();
});

test('Galerieordner nur auf Klick für das ausgewählte Event anlegen', async ({ page }) => {
  const date = '2018-01-19';
  const writes: string[] = [];
  await page.route('**/__media-import/preview', route => route.fulfill({
    json: { events: [{ date, title: 'Depeche Mode', hasPage: true, missingDirectory: true }], files: [], galleries: [] },
  }));
  await page.route('**/__media-import/gallery-directory?*', route => {
    writes.push(route.request().method() + ' ' + new URL(route.request().url()).search);
    return route.fulfill({ json: { date } });
  });
  await page.goto('/__media-import/?date=' + date);
  await expect(page.locator('#sync-status')).toContainText('2018/01/19/');
  await expect(page.locator('#website')).toBeHidden();
  expect(writes).toEqual([]);
  await page.getByRole('button', { name: 'Galerieordner anlegen' }).click();
  await expect(page.locator('#sync-status')).toContainText('angelegt');
  await expect(page.locator('#sync-preview')).toHaveText('Galerieabgleich prüfen');
  expect(writes).toEqual(['POST ?date=' + date]);
});

test('Nach Mitternacht: Zuordnung, Reihenfolge und Bestätigung im Bildimport', async ({ page }) => {
  const date = '2018-11-24';
  const next = '2018-11-25';
  const events = [{ date, title: 'Mind2Mode', hasPage: true }, { date: next, title: 'Sonntag', hasPage: true }];
  const sent: string[] = [];
  await page.route('**/__media-import/image?*', route => route.fulfill({ status: 204 }));
  await page.route('**/__media-import/preview*', route => {
    const params = new URL(route.request().url()).searchParams;
    const night = params.get('overnight') === date && params.get('until') === '00:59';
    const files = ['Zugabe.jpg', 'Abend.jpg'].map((name, i) => ({
      name, target: i ? '2018/11/24/2018-11-24_23-59-59.jpg' : '2018/11/' + (night ? '24' : '25') + '/2018-11-25_00-13-33.jpg',
      metadata: [], camera: [], isPhoto: true, event: { date: i || night ? date : next },
      followingDay: !i && night ? next : undefined,
    }));
    return route.fulfill({ json: { events, revision: night ? 'night' : 'base', files,
      overnight: night ? { date, until: '00:59' } : undefined,
      galleries: [{ date, images: night ? [{ name: 'Abend.jpg', caption: '23:59' }, { name: 'Zugabe.jpg', caption: '00:13' }] : [] }],
    } });
  });
  await page.route('**/__media-import/import*', route => {
    sent.push(route.request().url());
    return route.fulfill({ json: { imported: [], skipped: [] } });
  });
  await page.goto('/__media-import/?date=' + date);
  await expect(page.getByLabel('Zugabe.jpg')).toBeDisabled();
  await page.getByLabel('Abend.jpg').check();
  const picker = page.getByRole('button', { name: 'Fotos nach Mitternacht' });
  await expect(page.locator('#overnight-date')).toHaveText('am 25.11.2018');
  await picker.click();
  await page.getByRole('option', { name: 'Bis 00:59 Uhr' }).click();
  await expect(page.getByLabel('Zugabe.jpg')).toBeEnabled();
  await expect(page.getByLabel('Abend.jpg')).toBeChecked();
  await expect(page.locator('#gallery-preview figcaption').last()).toContainText('25.11.2018');
  await page.locator('#select-all').check();
  await page.locator('#import').click();
  const items = page.locator('#review-items li');
  await expect(items.first()).toContainText('Abend.jpg');
  await expect(items.last()).toContainText('2018-11-25_00-13-33.jpg');
  expect(sent).toEqual([]);
  await page.locator('#review-confirm').click();
  await expect.poll(() => sent.length).toBe(1);
  expect(new URL(sent[0]).searchParams.get('overnight')).toBe(date);
  await page.locator('#event').selectOption(next, { force: true });
  await expect(picker).toContainText('Nur Konzerttag');
  await expect(page.getByLabel('Abend.jpg')).toBeDisabled();
});
