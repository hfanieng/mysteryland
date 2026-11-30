import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { importMedia, planMediaImport } from '../../src/scripts/event/media.mjs';

test('preview leaves the inbox intact and import preserves conflicts and undated images', t => {
  const galleryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mysteryland-media-'));
  t.after(() => fs.rmSync(galleryRoot, { recursive: true, force: true }));
  const inboxDir = path.join(galleryRoot, 'inbox');
  fs.mkdirSync(inboxDir);
  const names = ['2017-12-08_21-00-00.jpeg', 'IMG_DUPLICATE.jpg', 'IMG_NO_DATE.jpg', 'IMG_READY.png'];
  for (const name of names) fs.writeFileSync(path.join(inboxDir, name), name);

  const readMetadata = (_, files) => files.map(SourceFile => ({
    SourceFile,
    DateTimeOriginal: SourceFile.endsWith('IMG_DUPLICATE.jpg') ? '2017:12:08 21:00:00' : undefined,
    ObjectName: SourceFile.endsWith('IMG_READY.png') ? '07.12.2019 – Extrabreit' : undefined,
  }));
  const plan = planMediaImport({ galleryRoot, inboxDir }, readMetadata);
  assert.deepEqual(fs.readdirSync(inboxDir).sort(), names);
  assert.equal(plan[0].target, '2017/12/08/2017-12-08_21-00-00.jpg');
  assert.equal(plan[3].target, '2019/12/07/2019-12-07_00-00-00.png');

  // A destination created after the preview must still be preserved.
  fs.mkdirSync(path.dirname(plan[0].targetFile), { recursive: true });
  fs.writeFileSync(plan[0].targetFile, 'existing');
  const result = importMedia(plan);
  assert.deepEqual(result.imported.map(entry => entry.name), ['IMG_READY.png']);
  assert.deepEqual(result.skipped.map(entry => entry.name), names.slice(0, 3));
  assert.equal(fs.readFileSync(plan[0].targetFile, 'utf8'), 'existing');
  assert.equal(fs.readFileSync(plan[3].targetFile, 'utf8'), 'IMG_READY.png');
  assert.deepEqual(fs.readdirSync(inboxDir).sort(), names.slice(0, 3));
});
