import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';

import { syncEventGallery } from '../../src/scripts/event/gallery.ts';

function fixture(context: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mysteryland-gallery-'));
  context.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const galleryRoot = path.join(root, 'gallery');
  const eventsRoot = path.join(root, 'events');
  const galleryDir = path.join(galleryRoot, '2026', '07', '17');
  const eventDir = path.join(eventsRoot, '2026');
  fs.mkdirSync(galleryDir, { recursive: true });
  fs.mkdirSync(eventDir, { recursive: true });
  fs.writeFileSync(path.join(galleryDir, '2026-07-17_17-30-00.jpg'), 'ticket');
  fs.writeFileSync(path.join(galleryDir, '2026-07-17_20-07-11.jpg'), 'photo');

  const eventFile = path.join(eventDir, '2026-07-17.mdx');
  fs.writeFileSync(eventFile, `---
title: "Die Toten Hosen live"
displayTitle: "Die Toten Hosen"
---
import Gallery from '@components/Gallery.astro';
import img1730 from '../../../gallery/2026/07/17/2026-07-17_17-30-00.jpg';
import album from '../../../gallery/cover/album.jpg';

Redaktioneller Bericht.

## Galerie

<Gallery
    images={[
        { src: img1730, alt: 'Ticket', title: 'Ticket' },
    ]}
/>

## Videos

Bleibt erhalten.
`);
  return { eventFile, eventsRoot, galleryRoot };
}

test('adds missing event images while preserving editorial content and existing labels', context => {
  const paths = fixture(context);
  const result = syncEventGallery('2026-07-17', { ...paths, write: true });
  const content = fs.readFileSync(paths.eventFile, 'utf8');

  assert.equal(result.changed, true);
  assert.deepEqual(result.additions, ['2026-07-17_20-07-11.jpg']);
  assert.match(content, /import img200711 from '.+2026-07-17_20-07-11\.jpg';/);
  assert.match(content, /\{ src: img1730, alt: 'Ticket', title: 'Ticket' \}/);
  assert.match(content, /\{ src: img200711, alt: 'Die Toten Hosen live um 20:07 Uhr', title: '20:07' \}/);
  assert.match(content, /Redaktioneller Bericht\./);
  assert.match(content, /Bleibt erhalten\./);
  assert.match(content, /import album from/);
});

test('is idempotent after all gallery images are synchronized', context => {
  const paths = fixture(context);
  syncEventGallery('2026-07-17', { ...paths, write: true });
  const result = syncEventGallery('2026-07-17', { ...paths, write: true });

  assert.equal(result.changed, false);
  assert.deepEqual(result.additions, []);
});

test('keeps interleaved component imports and editorial text across preview, sync and retry', context => {
  const paths = fixture(context);
  fs.writeFileSync(path.join(paths.galleryRoot, '2026/07/17/extra.jpg'), 'extra');
  const gallery = "import Gallery from '@components/Gallery.astro';";
  const interleaved = [
    gallery,
    "import album from '../../../gallery/cover/album.jpg';",
    '',
    '{/* Redaktioneller Hinweis */}',
  ].join('\r\n');
  const original = fs.readFileSync(paths.eventFile, 'utf8')
    .replace(gallery + '\n', '')
    .replace("import album from '../../../gallery/cover/album.jpg';", [
      interleaved,
      "import photo from '../../../gallery/2026/07/17/2026-07-17_20-07-11.jpg';",
    ].join('\n'))
    .replace(/\r?\n/g, '\r\n');
  fs.writeFileSync(paths.eventFile, original);

  const date = '2026-07-17';
  const preview = syncEventGallery(date, { ...paths, write: false });
  assert.deepEqual(preview.additions, ['extra.jpg']);
  assert.equal(fs.readFileSync(paths.eventFile, 'utf8'), original);
  assert.deepEqual(syncEventGallery(date, paths), preview);
  const updated = fs.readFileSync(paths.eventFile, 'utf8');
  assert.ok(updated.includes(interleaved));
  assert.doesNotMatch(updated, /(?<!\r)\n/);
  assert.match(updated, /src: photo,/);
  assert.equal(syncEventGallery(date, paths).changed, false);
});

test('stops before dropping an unmatched editorial gallery entry', context => {
  const paths = fixture(context);
  const original = fs.readFileSync(paths.eventFile, 'utf8').replace('src: img1730', 'src: album');
  fs.writeFileSync(paths.eventFile, original);
  assert.throws(() => syncEventGallery('2026-07-17', paths), /Unmatched gallery entries/);
  assert.equal(fs.readFileSync(paths.eventFile, 'utf8'), original);
});
