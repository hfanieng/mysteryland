import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';

import { syncEventGallery } from '../../scripts/event/gallery.ts';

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

test('Galerievorschau mit Revision schützt MDX und Bildbestand vor veralteter Bestätigung', context => {
  const paths = fixture(context);
  const date = '2026-07-17';
  const original = fs.readFileSync(paths.eventFile, 'utf8');
  const preview = () => syncEventGallery(date, { ...paths, write: false });
  const first = preview();
  assert.equal(fs.readFileSync(paths.eventFile, 'utf8'), original);
  assert.deepEqual(first.items.map(item => item.added), [false, true]);
  assert.equal(first.items[0].alt, 'Ticket');
  assert.ok(original.includes(first.before));
  const apply = (expectedRevision: string) => syncEventGallery(date, { ...paths, write: true, expectedRevision });
  fs.writeFileSync(path.join(paths.galleryRoot, '2026/07/17/2026-07-17_20-07-11.jpg'), 'changed');
  assert.throws(() => apply(first.revision), /erneut prüfen/);
  const second = preview();
  fs.appendFileSync(paths.eventFile, 'Nachtrag');
  assert.throws(() => apply(second.revision), /erneut prüfen/);
  assert.equal(fs.readFileSync(paths.eventFile, 'utf8'), original + 'Nachtrag');
  const third = preview();
  apply(third.revision);
  const saved = fs.readFileSync(paths.eventFile, 'utf8');
  assert.ok(saved.includes(third.after));
  assert.ok(saved.endsWith('Nachtrag'));
  assert.equal(preview().changed, false);
});

test('Plakat wird anhand der Metadaten erkannt und vor dem Ticket einsortiert', async context => {
  const paths = fixture(context);
  const { default: sharp } = await import('sharp');
  const poster = path.join(paths.galleryRoot, '2026/07/17/2026-07-17_00-00-00.jpg');
  await sharp({ create: { width: 4, height: 4, channels: 3, background: 'red' } })
    .withXmp('<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:subject><rdf:Bag><rdf:li>Plakat</rdf:li></rdf:Bag></dc:subject></rdf:Description></rdf:RDF></x:xmpmeta>')
    .jpeg().toFile(poster);
  const preview = syncEventGallery('2026-07-17', { ...paths, write: false });
  assert.equal(preview.items[0].alt, 'Plakat · Die Toten Hosen');
  assert.equal(preview.items[0].credit, undefined);
  assert.equal(preview.items[1].alt, 'Ticket');
});

test('erste Galerie erst nach Bestätigung vor den Presseberichten einfügen', context => {
  const paths = fixture(context);
  const date = '2026-07-17';
  const original = `---
title: "Berlin"
---
import EventFacts from '@components/EventFacts.astro';

<EventFacts />

Bericht

## Presseberichte

Links
`;
  fs.writeFileSync(paths.eventFile, original);
  const preview = syncEventGallery(date, { ...paths, write: false });
  assert.equal(fs.readFileSync(paths.eventFile, 'utf8'), original);
  assert.equal(preview.before, '');
  assert.match(preview.after, /^## Galerie/);
  syncEventGallery(date, { ...paths, expectedRevision: preview.revision });
  const result = fs.readFileSync(paths.eventFile, 'utf8');
  assert.match(result, /import Gallery .*\nimport img1730/);
  assert.match(result, /Bericht\n\n## Galerie[\s\S]*img200711[\s\S]*## Presseberichte\n\nLinks/);
  assert.equal(syncEventGallery(date, { ...paths, write: false }).changed, false);
});

test('vorhandene Galerieüberschrift und optionalen Import beim ersten Abgleich wiederverwenden', context => {
  const paths = fixture(context);
  const date = '2026-07-17';
  for (const existingImport of [false, true]) {
    const original = [
      '---', 'title: "Berlin"', '---',
      "import EventFacts from '@components/EventFacts.astro';",
      ...(existingImport ? ["import Gallery from '@components/Gallery.astro';"] : []),
      '', '<EventFacts />', '', '## Bericht', '', 'Text', '', '## Galerie', '', '', '', '## Setlist', '', 'Titel', '',
    ].join('\n');
    fs.writeFileSync(paths.eventFile, original);
    const preview = syncEventGallery(date, { ...paths, write: false });
    assert.equal(fs.readFileSync(paths.eventFile, 'utf8'), original);
    assert.equal(preview.newImports.length, existingImport ? 2 : 3);
    assert.match(preview.after, /^<Gallery/);
    syncEventGallery(date, { ...paths, expectedRevision: preview.revision });
    const result = fs.readFileSync(paths.eventFile, 'utf8');
    assert.equal(result.match(/^## Galerie$/gm)?.length, 1);
    assert.equal(result.match(/^import Gallery /gm)?.length, 1);
    assert.match(result, /Text\n\n## Galerie\n\n<Gallery[\s\S]*img200711[\s\S]*\/>\n\n## Setlist\n\nTitel/);
    assert.equal(syncEventGallery(date, { ...paths, write: false }).changed, false);
  }
});

test('Mehrzeiliges Galeriemotiv mit verschachtelter Bildunterschrift bleibt unverändert', t => {
  const paths = fixture(t);
  const item = [
    '        {',
    '            src: img1730,',
    "            alt: 'Ticket mit } und Komma,',",
    "            captionParts: [{ icon: 'lucide:calendar', value: '17.07.2026' }],",
    '        },',
  ].join('\r\n');
  const original = fs.readFileSync(paths.eventFile, 'utf8').replace(/\n/g, '\r\n')
    .replace(/ +\{ src: img1730,.*\},/, item);
  fs.writeFileSync(paths.eventFile, original);
  const preview = syncEventGallery('2026-07-17', { ...paths, write: false });
  assert.equal(preview.items[0].alt, 'Ticket mit } und Komma,');
  assert.equal(fs.readFileSync(paths.eventFile, 'utf8'), original);
  syncEventGallery('2026-07-17', { ...paths, expectedRevision: preview.revision });
  assert.ok(fs.readFileSync(paths.eventFile, 'utf8').includes(item));
  assert.equal(syncEventGallery('2026-07-17', { ...paths, write: false }).changed, false);
});
