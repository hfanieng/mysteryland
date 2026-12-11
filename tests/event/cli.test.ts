import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { buildArgs, commands, validateInput } from '../../scripts/event/cli.ts';

test('defines every event workflow command exactly once', () => {
  const scripts = commands.map((command) => command.script);
  assert.equal(new Set(scripts).size, scripts.length);
  assert.deepEqual(scripts.filter((script) => script.startsWith('event:')).sort(), [
    'event:album',
    'event:covers',
    'event:gallery',
    'event:media',
    'event:og',
    'event:outbox',
    'event:seo',
    'event:setlist',
    'event:social',
  ]);
});

test('validates and normalizes command arguments', () => {
  const album = commands.find((command) => command.id === 'album');
  assert.ok(album);
  assert.deepEqual(buildArgs(album, { date: '2026-07-25', asin: 'b07wgjjggg' }), ['2026-07-25', 'B07WGJJGGG']);
  assert.throws(() => buildArgs(album, { date: '25.07.2026', asin: 'invalid' }), /Ungültiger Wert/);
  assert.throws(() => buildArgs(album, { date: '2026-02-29', asin: 'B07WGJJGGG' }), /Ungültiger Wert/);
  assert.deepEqual(validateInput({ required: false, validate: () => false }, ''), { value: '' });
});

test('adds optional flags only after confirmation', () => {
  const gallery = commands.find((command) => command.id === 'gallery');
  assert.ok(gallery);
  assert.deepEqual(buildArgs(gallery, { date: '2026-07-25' }, true), ['2026-07-25', '--dry-run']);
  assert.deepEqual(buildArgs(gallery, { date: '2026-07-25' }, false), ['2026-07-25']);
});

test('prints help without requiring an interactive terminal', () => {
  const result = spawnSync(process.execPath, ['scripts/event/cli.ts', '--help'], { encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /npm run event/);
});
