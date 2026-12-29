import { syncEventGallery } from '../../scripts/event/gallery.ts';
import { inspectConflicts } from '../../scripts/dev/media-conflicts.ts';
import { nextEventDay } from '../../src/lib/event-date.ts';
import { existingGalleryImage, selectedMedia } from '../../scripts/dev/media-import.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { importMedia, planMediaImport, previewEventGalleries } from '../../scripts/event/media.ts';

test('preview derives event fields and identifies a ticket front by its unique euro keyword', t => {
  const galleryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mysteryland-media-'));
  t.after(() => fs.rmSync(galleryRoot, { recursive: true, force: true }));
  const inboxDir = path.join(galleryRoot, 'inbox');
  fs.mkdirSync(inboxDir);
  const keywordsByFile = {
    'front.jpg': ['Ticket', '€27.00', 'Deutschland', 'Konzert', 'Stadthalle', 'Extrabreit', 'Hagen', '2017'],
    'decimal-comma.jpg': ['€ 27,50'],
    'conflicting.jpg': ['€27.00', '€28.00'],
    'invalid.jpg': ['€unbekannt'],
    'back.jpg': ['Ticket'],
  };
  for (const name of Object.keys(keywordsByFile)) fs.writeFileSync(path.join(inboxDir, name), name);

  const plan = planMediaImport({ galleryRoot, inboxDir, exiftool: 'exiftool' }, (_, files) => files.map(SourceFile => ({
    SourceFile,
    DateTimeOriginal: '2017:12:08 21:00:00',
    'Caption-Abstract': 'Extrabreit @ Hagen / Stadthalle',
    Keywords: keywordsByFile[path.basename(SourceFile) as keyof typeof keywordsByFile],
    Subject: path.basename(SourceFile) === 'front.jpg' ? ['€27.00'] : undefined,
  })));
  const events = new Map(plan.map(entry => [entry.name, entry.event]));

  assert.deepEqual(events.get('front.jpg'), {
    name: 'Extrabreit',
    city: 'Hagen',
    venue: 'Stadthalle',
    country: 'Deutschland',
    category: 'Konzert',
    date: '2017-12-08',
    year: '2017',
    yearIssue: undefined,
    imageTime: '21:00:00',
    price: 27,
    ticketFront: true,
    priceIssue: undefined,
  });
  assert.equal(events.get('decimal-comma.jpg')?.price, 27.5);
  assert.equal(events.get('back.jpg')?.ticketFront, false);
  assert.equal(events.get('conflicting.jpg')?.ticketFront, false);
  assert.equal(events.get('conflicting.jpg')?.price, undefined);
  assert.ok(events.get('conflicting.jpg')?.priceIssue);
  assert.equal(events.get('invalid.jpg')?.ticketFront, false);
  assert.ok(events.get('invalid.jpg')?.priceIssue);
});

test('preview checks year keywords against the EXIF capture year even when the filename supplies the import date', t => {
  const galleryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mysteryland-media-'));
  t.after(() => fs.rmSync(galleryRoot, { recursive: true, force: true }));
  const inboxDir = path.join(galleryRoot, 'inbox');
  fs.mkdirSync(inboxDir);
  const metadataByName = new Map([
    ['2019-12-08_21-00-00.jpg', { SubSecDateTimeOriginal: '2017:12:08 21:00:00.000+01:00', Keywords: ['2019'] }],
    ['exif-only.jpg', { DateTimeOriginal: '2017:12:08 21:00:00' }],
    ['tag-only.jpg', { Subject: [2018] }],
    ['ambiguous.jpg', { Keywords: ['2017', '2018'] }],
  ]);
  for (const name of metadataByName.keys()) fs.writeFileSync(path.join(inboxDir, name), name);
  const plan = planMediaImport({ galleryRoot, inboxDir, exiftool: 'exiftool' }, (_, files) =>
    files.map(SourceFile => ({ SourceFile, ...metadataByName.get(path.basename(SourceFile)) })),
  );
  const events = new Map(plan.map(entry => [entry.name, entry.event]));

  const conflict = events.get('2019-12-08_21-00-00.jpg');
  assert.equal(conflict?.date, '2019-12-08');
  assert.equal(conflict?.year, '2017');
  assert.equal(conflict?.yearIssue, 'EXIF-Aufnahmedatum: 2017. Jahres-Schlagwörter: 2019.');
  assert.equal(events.get('exif-only.jpg')?.year, '2017');
  assert.equal(events.get('tag-only.jpg')?.year, '2018');
  assert.equal(events.get('ambiguous.jpg')?.year, undefined);
  assert.ok(events.get('ambiguous.jpg')?.yearIssue);
});

test('preview leaves the inbox intact and import preserves conflicts and undated images', t => {
  const galleryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mysteryland-media-'));
  t.after(() => fs.rmSync(galleryRoot, { recursive: true, force: true }));
  const inboxDir = path.join(galleryRoot, 'inbox');
  fs.mkdirSync(inboxDir);
  const names = ['2017-12-08_21-00-00.jpeg', 'IMG_DUPLICATE.jpg', 'IMG_NO_DATE.jpg', 'IMG_READY.png'];
  for (const name of names) fs.writeFileSync(path.join(inboxDir, name), name);

  const readMetadata = (_: string, files: string[]) => files.map(SourceFile => ({
    SourceFile,
    DateTimeOriginal: SourceFile.endsWith('IMG_DUPLICATE.jpg') ? '2017:12:08 21:00:00' : undefined,
    ObjectName: SourceFile.endsWith('IMG_READY.png') ? '07.12.2019 – Extrabreit' : undefined,
    Description: 'Hagen, Stadthalle',
    ImageDescription: 'Hagen, Stadthalle',
    Subject: ['Ticket', 'Extrabreit', 2019],
    Keywords: ['Ticket'],
  }));
  const plan = planMediaImport({ galleryRoot, inboxDir, exiftool: 'exiftool' }, readMetadata);
  assert.deepEqual(fs.readdirSync(inboxDir).sort(), names);
  assert.equal(plan[0].target, '2017/12/08/2017-12-08_21-00-00.jpg');
  assert.equal(plan[3].target, '2019/12/07/2019-12-07_00-00-00.png');
  assert.deepEqual(plan[3].metadata, [
    ['Titel', '07.12.2019 – Extrabreit'],
    ['Beschreibung', 'Hagen, Stadthalle'],
    ['Stichwörter', 'Ticket, Extrabreit, 2019'],
  ]);

  // A destination created after the preview must still be preserved.
  const collision = plan[0];
  const ready = plan[3];
  assert.ok(collision?.reason === undefined && collision && ready?.reason === undefined && ready);
  fs.mkdirSync(path.dirname(collision.targetFile), { recursive: true });
  fs.writeFileSync(collision.targetFile, 'existing');
  const result = importMedia(plan);
  assert.deepEqual(result.imported.map(entry => entry.name), ['IMG_READY.png']);
  assert.deepEqual(result.skipped.map(entry => entry.name), names.slice(0, 3));
  assert.equal(fs.readFileSync(collision.targetFile, 'utf8'), 'existing');
  assert.equal(fs.readFileSync(ready.targetFile, 'utf8'), 'IMG_READY.png');
  assert.deepEqual(fs.readdirSync(inboxDir).sort(), names.slice(0, 3));
});

test('event gallery previews put the ticket before tagged photos and caption photos from EXIF capture time', t => {
  const galleryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mysteryland-media-'));
  t.after(() => fs.rmSync(galleryRoot, { recursive: true, force: true }));
  const inboxDir = path.join(galleryRoot, 'inbox');
  fs.mkdirSync(inboxDir);
  const fixture = new Map([
    ['a-late.jpg', { Subject: ['Foto'], DateTimeOriginal: '2017:12:08 21:34:56' }],
    ['b-early.jpg', {
      Keywords: ['foto'], SubSecDateTimeOriginal: '2017:12:08 21:12:34.469+01:00',
      Make: 'Apple', Model: 'iPhone 8 Plus', FNumber: 1.8, ExposureTime: '1/4', ISO: 100, ExposureCompensation: 0,
    }],
    ['2017-12-08_19-00-00.jpg', { Subject: ['Foto'] }],
    ['ticket.jpg', { Subject: ['Ticket', '€27.00'], DateTimeOriginal: '2017:12:08 23:00:00' }],
    ['ticket-back.jpg', { Subject: ['Ticket'], DateTimeOriginal: '2017:12:08 20:00:00' }],
    ['flyer.jpg', { Subject: ['Flyer'], DateTimeOriginal: '2017:12:08 20:00:00' }],
    ['other.jpg', { Subject: ['Foto'], DateTimeOriginal: '2017:12:08 22:34:56', Description: 'Andere Band@Hagen/Stadthalle' }],
    ['other-ticket.jpg', { Subject: ['Ticket'], DateTimeOriginal: '2017:12:08 19:00:00', Description: 'Andere Band@Hagen/Stadthalle' }],
  ]);
  for (const name of fixture.keys()) fs.writeFileSync(path.join(inboxDir, name), name);
  const plan = planMediaImport({ galleryRoot, inboxDir, exiftool: 'exiftool' }, (_, files) =>
    files.map(SourceFile => ({
      SourceFile, Description: 'Extrabreit@Hagen/Stadthalle', ...fixture.get(path.basename(SourceFile)),
    })),
  );

  const galleries = previewEventGalleries(plan);
  assert.deepEqual(galleries.map(gallery => gallery.name).sort(), ['Andere Band', 'Extrabreit']);
  assert.deepEqual(galleries.find(gallery => gallery.name === 'Extrabreit')?.images, [
    { name: 'ticket.jpg', caption: undefined },
    { name: 'b-early.jpg', caption: '21:12' },
    { name: 'a-late.jpg', caption: '21:34' },
    { name: '2017-12-08_19-00-00.jpg', caption: undefined },
  ]);
  assert.deepEqual(galleries.find(gallery => gallery.name === 'Andere Band')?.images, [
    { name: 'other-ticket.jpg', caption: undefined },
    { name: 'other.jpg', caption: '22:34' },
  ]);
  assert.deepEqual(plan.find(entry => entry.name === 'b-early.jpg')?.camera, [
    ['Kamera / Scanner', 'Apple iPhone 8 Plus'],
    ['Blende', 'ƒ/1,8'],
    ['Belichtungszeit', '1/4 s'],
    ['ISO', '100'],
    ['Belichtungskorrektur', '0 EV'],
  ]);
});

test('GUI imports only the confirmed subset for one date and rejects invalid batches before moving files', t => {
  const galleryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mysteryland-selection-'));
  t.after(() => fs.rmSync(galleryRoot, { recursive: true, force: true }));
  const inboxDir = path.join(galleryRoot, 'inbox');
  const target = path.join(galleryRoot, '2026/12/25');
  fs.mkdirSync(inboxDir);
  fs.mkdirSync(target, { recursive: true });
  const date = '2026-12-25';
  const chosen = '2026-12-25_20-00-00.jpg';
  const other = '2026-12-26_19-00-00.jpg';
  const taken = '2026-12-25_19-00-00.jpg';
  const ignored = '2026-12-25_21-00-00.jpg';
  fs.writeFileSync(path.join(target, taken), 'Ticket');
  for (const name of [chosen, other, taken, ignored]) fs.writeFileSync(path.join(inboxDir, name), name);
  const plan = planMediaImport({ galleryRoot, inboxDir, exiftool: '' }, () => []);
  for (const names of [[], [chosen, other], [chosen, taken], [chosen, chosen], ['../unknown.jpg']]) {
    assert.equal(selectedMedia(plan, { date, names }), undefined);
  }
  assert.equal(selectedMedia(plan, {}), undefined);
  const selected = selectedMedia(plan, { date, names: [chosen] });
  assert.ok(selected);
  assert.equal(importMedia(selected).imported.length, 1);
  assert.deepEqual(fs.readdirSync(inboxDir).sort(), [other, taken, ignored].sort());
  assert.equal(fs.readFileSync(path.join(target, taken), 'utf8'), 'Ticket');
  assert.equal(fs.readFileSync(path.join(target, chosen), 'utf8'), chosen);
});

test('Mind2Mode: Folgetag nur auf Wunsch, mit Originaldatum und zeitlicher Reihenfolge bis zur MDX', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mind2mode-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const date = '2018-11-24';
  const inboxDir = path.join(root, 'inbox');
  const galleryRoot = path.join(root, 'gallery');
  const eventsRoot = path.join(root, 'events');
  const paths = { galleryRoot, inboxDir, exiftool: '' };
  fs.mkdirSync(inboxDir);
  fs.mkdirSync(path.join(eventsRoot, '2018'), { recursive: true });
  const mdx = path.join(eventsRoot, '2018', date + '.mdx');
  fs.writeFileSync(mdx, "---\ntitle: Mind2Mode\n---\nimport EventFacts from '@components/EventFacts.astro';\n\n<EventFacts />\n");
  const times: Record<string, string> = {
    'a.jpg': '25 00:33:13', 'b.jpg': '24 23:59:59', 'c.jpg': '25 00:00:00',
    'd.jpg': '25 00:59:59', 'late.jpg': '25 01:00:00', 'ticket.jpg': '25 00:15:00',
    'poster.jpg': '25 00:20:00', 'later.jpg': '26 00:30:00',
  };
  for (const name of Object.keys(times)) fs.writeFileSync(path.join(inboxDir, name), name);
  const plan = (until?: string) => planMediaImport({ ...paths, overnight: until ? { date, until } : undefined },
    (_, files) => files.map(SourceFile => {
      const name = path.basename(SourceFile);
      return { SourceFile, DateTimeOriginal: '2018:11:' + times[name],
        Subject: name === 'ticket.jpg' ? ['Ticket'] : name === 'poster.jpg' ? ['Foto', 'Plakat'] : ['Foto'] };
    }));
  const names = ['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg'];
  assert.equal(selectedMedia(plan(), { date, names }), undefined);
  const night = plan('00:59');
  assert.deepEqual(night.filter(f => f.event.date === date).map(f => f.name), names);
  assert.deepEqual(previewEventGalleries(night).find(g => g.date === date)?.images.map(i => i.caption),
    ['23:59', '00:00', '00:33', '00:59']);
  const state = () => inspectConflicts(plan('00:59'), galleryRoot, eventsRoot);
  assert.notEqual(state().revision, inspectConflicts(plan(), galleryRoot, eventsRoot).revision);
  const selected = selectedMedia(night, { date, names })!;
  assert.equal(importMedia(selected).imported.length, 4);
  const gallery = syncEventGallery(date, { galleryRoot, eventsRoot, write: false });
  assert.deepEqual(gallery.items.map(item => item.filename), [
    '2018-11-24_23-59-59.jpg', '2018-11-25_00-00-00.jpg', '2018-11-25_00-33-13.jpg', '2018-11-25_00-59-59.jpg',
  ]);
  assert.equal(fs.existsSync(path.join(galleryRoot, '2018/11/25')), false);
  assert.equal(fs.readFileSync(path.join(galleryRoot, '2018/11/24/2018-11-25_00-33-13.jpg'), 'utf8'), 'a.jpg');
  fs.writeFileSync(path.join(inboxDir, 'a.jpg'), 'new');
  const conflict = state().files.find(f => f.name === 'a.jpg')!.conflict!;
  assert.equal(conflict.slots[1], '2018/11/24/2018-11-25_00-33-14.jpg');
  assert.equal(conflict.replacements[0].target, conflict.slots[0]);
  assert.equal(nextEventDay('2018-12-31'), '2019-01-01');
  assert.equal(nextEventDay('2024-02-29'), '2024-03-01');
});

test('Galerievorschau akzeptiert vorhandene Bildnamen und begrenzt den Zugriff auf das Eventverzeichnis', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'preview-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const folder = '2027/02/21/';
  fs.mkdirSync(path.join(root, folder), { recursive: true });
  for (const name of ['thundermother-mothers-of-thunder-tour-2027.jpg', '2027-02-21 17-30-02.JPG', '2027-02-21_23-00-00-2.jpeg', '2027-02-22_00-05-00.webp']) {
    const file = path.join(root, folder, name);
    fs.writeFileSync(file, 'image');
    assert.equal(existingGalleryImage(root, folder + name), file);
  }
  fs.writeFileSync(path.join(root, folder, 'note.md'), 'text');
  fs.symlinkSync('note.md', path.join(root, folder, 'link.jpg'));
  for (const name of ['note.md', 'link.jpg', 'missing.jpg', '../21/link.jpg', 'a/b.jpg', '..\\file.jpg']) {
    assert.equal(existingGalleryImage(root, folder + name), undefined);
  }
});
