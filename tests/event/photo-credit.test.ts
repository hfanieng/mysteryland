import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { createEventOgImage } from '../../scripts/event/og.ts';
import { test } from 'node:test';
import ExifReader from 'exifreader';
import imageService from '../../src/lib/event-photo-image-service.ts';
import { ownPhotoCredit } from '../../src/lib/photo-credit.ts';

const photo = new URL('../../src/content/gallery/2026/06/03/2026-06-03_21-03-06.jpg', import.meta.url);

function assertCredit(image: Uint8Array) {
  const { xmp } = ExifReader.load(image, { expanded: true });
  assert.equal(xmp?.creator?.description, 'Heiko Fanieng');
  assert.equal(xmp?.rights?.description, '(C) 2026 | mysteryland.biz | fanieng.com');
}

test('Open Graph exports retain the credit and the 1200 by 630 frame', async context => {
  const ogRoot = await mkdtemp(path.join(tmpdir(), 'event-og-'));
  context.after(() => rm(ogRoot, { recursive: true, force: true }));
  const { filePath } = await createEventOgImage({ eventDate: '2026-06-03', sourceImage: fileURLToPath(photo), ogRoot });
  const image = await readFile(filePath);
  const { width, height, format } = await sharp(image).metadata();
  assert.deepEqual({ width, height, format }, { width: 1200, height: 630, format: 'jpeg' });
  assertCredit(image);
});

test('only tagged photos with verified ownership get the archive photo credit', () => {
  const notice = '© Heiko Fanieng';
  assert.deepEqual(ownPhotoCredit(['Foto'], [], [notice]), { creator: 'Heiko Fanieng', copyright: notice });
  assert.equal(ownPhotoCredit(['Foto'], ['Andere Fotografin'], [notice]), undefined);
  assert.equal(ownPhotoCredit(['Foto'], [], []), undefined);
  for (const tag of ['Ticket', 'Plakat', 'Flyer', 'Running Order']) {
    assert.equal(ownPhotoCredit(['Foto', tag], ['Heiko Fanieng'], [notice]), undefined);
  }
});

test('Astro WebP derivatives preserve the photo credit without changing the encoded image', async () => {
  const input = await readFile(photo);
  const options = { src: '/@fs/src/content/gallery/2026/06/03/2026-06-03_21-03-06.jpg', width: 120, format: 'webp' };
  const config = { service: { config: {} } } as Parameters<typeof imageService.transform>[2];
  const logger = console as unknown as Parameters<typeof imageService.transform>[3];
  const credited = await imageService.transform(input, options, config, logger);
  const plain = await imageService.transform(input, { ...options, src: '/outside.jpg' }, config, logger);
  assertCredit(credited.data);
  // The original RIFF chunks after the file header must still be present byte-for-byte.
  assert.ok(Buffer.from(credited.data).includes(plain.data.subarray(12)));
});
