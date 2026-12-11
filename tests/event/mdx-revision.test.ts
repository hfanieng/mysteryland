import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const date = '2027-02-21';
const asin = 'B000000001';
const cases = [
  {
    command: 'album', args: [asin], expected: '/dp/' + asin,
    response: '<span id="productTitle">Testalbum</span> "hiRes":"https://example.invalid/cover.jpg"',
  },
  {
    command: 'setlist', args: [], expected: '<li>Testlied</li>',
    response: JSON.stringify({ setlist: [{
      artist: { name: 'Testband' }, url: 'https://example.invalid/setlist',
      sets: { set: [{ song: [{ name: 'Testlied' }] }] },
    }] }),
  },
];

for (const { command, args, response, expected } of cases) {
  test(`event:${command} preserves an edit made during fetch and succeeds on retry`, context => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'event-revision-'));
    context.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const directory = path.join(root, '2027');
    fs.mkdirSync(directory);
    const file = path.join(directory, date + '.mdx');
    const original = '---\ntitle: Testband\n---\n## Setlist\n\nTBA\n';
    const edit = '\n## Bericht\n\nRedaktionelle Korrektur.\n';
    fs.writeFileSync(file, original);
    fs.writeFileSync(path.join(root, asin + '.jpg'), 'existing cover');

    function run(editDuringFetch: boolean) {
      const preload = `
        import { appendFileSync } from 'node:fs';
        globalThis.fetch = async () => {
          ${editDuringFetch ? `appendFileSync(${JSON.stringify(file)}, ${JSON.stringify(edit)});` : ''}
          return new Response(${JSON.stringify(response)});
        };
      `;
      return spawnSync(process.execPath, [
        '--import', 'data:text/javascript,' + encodeURIComponent(preload),
        `src/scripts/event/${command}.ts`, date, ...args,
      ], {
        encoding: 'utf8',
        env: { ...process.env, EVENTS_ROOT: root, COVERS_ROOT: root, SETLIST_API_KEY: 'test' },
      });
    }

    const conflict = run(true);
    assert.equal(conflict.status, 1, conflict.stdout + conflict.stderr);
    assert.match(conflict.stderr, /Datei wurde inzwischen geändert/);
    assert.equal(fs.readFileSync(file, 'utf8'), original + edit);

    const retry = run(false);
    assert.equal(retry.status, 0, retry.stderr);
    const updated = fs.readFileSync(file, 'utf8');
    assert.ok(updated.includes(edit.trim()));
    assert.ok(updated.includes(expected));
    assert.deepEqual(fs.readdirSync(directory), [path.basename(file)]);
  });
}

for (const command of ['gallery', 'seo', 'localize-album-covers']) {
  test(`${command} preserves a concurrent edit and can be retried`, context => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'event-write-'));
    context.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const events = path.join(root, 'src/content/docs/events/2027');
    const gallery = path.join(root, 'src/content/gallery/2027/02/21');
    fs.mkdirSync(events, { recursive: true });
    fs.mkdirSync(gallery, { recursive: true });
    const file = path.join(events, date + '.mdx');
    const cover = `${date}_05_${asin}.jpg`;
    const original = [
      '---', 'title: Test', 'description: TODO', '---',
      "import Gallery from '@components/Gallery.astro';",
      command === 'localize-album-covers' ? `import album from '../../../gallery/2027/02/21/${cover}';` : '',
      '', '<Gallery', '    images={[', '', '    ]}', '/>', '',
    ].join('\n');
    fs.writeFileSync(file, original);
    if (command === 'gallery') fs.writeFileSync(path.join(gallery, 'photo.jpg'), 'photo');
    if (command === 'localize-album-covers') fs.writeFileSync(path.join(gallery, cover), 'cover');

    // Simulate an editor saving between the revision check and the file replacement.
    const edit = '\nRedaktionelle Ergänzung.\n';
    const preload = `
      import fs from 'node:fs';
      const rename = fs.renameSync;
      fs.renameSync = (source, target) => {
        if (source.endsWith(".mdx")) fs.appendFileSync(source, ${JSON.stringify(edit)});
        rename(source, target);
      };
    `;
    const script = path.resolve('src/scripts/event', command + '.ts');
    const args = command === 'gallery' ? [date] : command === 'seo' ? ['--write'] : [];
    const run = (...options: string[]) => spawnSync(process.execPath, [...options, script, ...args], {
      cwd: root, encoding: 'utf8',
      env: { ...process.env, EVENTS_ROOT: path.dirname(events), GALLERY_ROOT: path.join(root, 'src/content/gallery') },
    });
    const conflict = run('--import', 'data:text/javascript,' + encodeURIComponent(preload));
    assert.equal(conflict.status, 1, conflict.stdout + conflict.stderr);
    assert.match(conflict.stderr, /Datei wurde inzwischen geändert/);
    assert.equal(fs.readFileSync(file, 'utf8'), original + edit);
    if (command === 'localize-album-covers') assert.ok(fs.existsSync(path.join(gallery, cover)));

    const retry = run();
    assert.equal(retry.status, 0, retry.stderr);
    const updated = fs.readFileSync(file, 'utf8');
    assert.ok(updated.endsWith(edit));
    assert.notEqual(updated, original + edit);
    if (command === 'localize-album-covers') {
      assert.ok(updated.includes(`../../../gallery/cover/${asin}.jpg`));
      assert.ok(!fs.existsSync(path.join(gallery, cover)));
    }
  });
}
