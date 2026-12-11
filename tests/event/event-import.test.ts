import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { insertAlbum } from '../../scripts/event/album-import.ts';
import { addSetlists } from '../../scripts/event/setlist-import.ts';

test('album insertion reuses imports and preserves the following report', () => {
  const body = `import { Image } from 'astro:assets';
import albumB000000001 from '../../../gallery/cover/B000000001.jpg';

## Album

TODO

## Bericht

Original`;
  const result = insertAlbum(body, 'B000000001', 'B000000001.jpg', 'Album', 'https://example.org/');
  assert.equal(result.match(/^import /gm)?.length, 2);
  assert.match(result, /<Image src=\{albumB000000001\}/);
  assert.ok(result.endsWith('## Bericht\n\nOriginal'));
  assert.ok(!result.includes('TODO'));
});

test('setlist import keeps partial results and fills only the missing band on retry', async context => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'setlist-import-'));
  context.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, '2027'));
  const file = path.join(root, '2027/2027-02-21.mdx');
  fs.writeFileSync(file, '---\r\nartist: [A, B]\r\n---\r\n## Setlists\r\n\r\n## Bericht\r\nOriginal');
  const entry = (name: string) => ({
    artist: { name }, url: 'https://example.org/', sets: { set: [{ song: [{ name: 'Rock & Roll' }] }] },
  });
  const first = await addSetlists(root, '2027-02-21', async url => {
    const params = new URL(url).searchParams;
    assert.equal(params.get('date'), '21-02-2027');
    if (params.get('artistName') === 'B') throw new Error('offline');
    return { setlist: [entry('A')] };
  });
  assert.equal(first.warning, 'offline');
  assert.deepEqual(first.missing, ['B']);
  const retry = await addSetlists(root, '2027-02-21', async () => ({ setlist: [entry('B')] }));
  assert.equal(retry.added, 1);
  const updated = fs.readFileSync(file, 'utf8');
  assert.deepEqual(updated.match(/<Card title="[AB]"/g), ['<Card title="A"', '<Card title="B"']);
  assert.match(updated, /Rock &amp; Roll/);
  assert.doesNotMatch(updated, /(?<!\r)\n/);
  assert.ok(updated.endsWith('## Bericht\r\nOriginal'));
  const unchanged = await addSetlists(root, '2027-02-21', async () => assert.fail('Unexpected request'));
  assert.equal(unchanged.added, 0);
});
