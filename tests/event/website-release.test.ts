import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { websiteRelease } from '../../scripts/dev/website-release.ts';

const date = '2026-12-25';
const pause = () => new Promise(resolve => setImmediate(resolve));

function fixture(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'website-release-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  execFileSync('git', ['init', '-q'], { cwd: root });
  const image = 'src/content/gallery/2026/12/25/2026-12-25_00-00-00.jpg';
  const event = 'src/content/docs/events/2026/2026-12-25.mdx';
  for (const file of [image, event]) fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, image), 'poster');
  fs.writeFileSync(path.join(root, event), `import Gallery from '@components/Gallery.astro';
import poster from '../../../gallery/2026/12/25/2026-12-25_00-00-00.jpg';
<Gallery images={[
  { src: poster, alt: 'Plakat' },
]} />
`);
  const tree = Object.fromEntries([image, event].map(file =>
    [file, execFileSync('git', ['hash-object', file], { cwd: root, encoding: 'utf8' }).trim()]));
  const run = { id: 42, run_attempt: 1, head_sha: 'a'.repeat(40), status: 'completed', conclusion: 'success' };
  const jobs = [{ conclusion: 'success' }];
  const api = async ([route]: string[]) => JSON.stringify(route.includes('/workflows/') ? run : route.endsWith('/jobs') ? jobs : tree);
  return { root, api, jobs, tree, image, event, run };
}

test('Prüfung, Deployment und Bestätigung sind getrennt und an Event und Lauf gebunden', async t => {
  const { root, api, run, jobs, tree, image, event } = fixture(t);
  const release = websiteRelease(root, api, async () => true);
  assert.equal((await release.status(date, 'deployment')).key, undefined);
  assert.equal((await release.status(date, 'verify')).check.status, 'running');
  await pause();
  const local = await release.status(date, 'status');
  assert.equal(local.check.status, 'passed');
  assert.equal(local.confirmedAt, undefined);
  jobs[0].conclusion = 'skipped';
  assert.equal((await release.status(date, 'deployment')).remote?.status, 'failed');
  jobs[0].conclusion = 'success';
  const expected = tree[image];
  tree[image] = 'older';
  const different = await release.status(date, 'deployment');
  assert.equal(different.remote?.status, 'different');
  assert.equal(different.key, undefined);
  tree[image] = expected;
  const matching = await release.status(date, 'deployment');
  assert.ok(matching.key);
  assert.equal(matching.confirmedAt, undefined);
  await assert.rejects(release.status(date, 'confirm', 'wrong'));
  const confirmed = await release.status(date, 'confirm', matching.key);
  assert.ok(confirmed.confirmedAt);
  assert.equal((await websiteRelease(root, api).status(date, 'deployment')).confirmedAt, confirmed.confirmedAt);
  run.run_attempt++;
  await assert.rejects(release.status(date, 'confirm', matching.key));
  assert.equal((await release.status(date, 'deployment')).confirmedAt, undefined);
  fs.appendFileSync(path.join(root, event), 'Nachtrag');
  assert.equal((await release.status(date, 'status')).check.status, 'stale');
  await assert.rejects(release.status('../invalid', 'verify'));
});

test('Keine Freigabe bei fehlgeschlagener Prüfung, Ausfall oder noch offener Galerie', async t => {
  const { root, image } = fixture(t);
  let starts = 0;
  const release = websiteRelease(root, async () => { throw new Error('offline'); }, async () => {
    starts++;
    await pause();
    return false;
  });
  await release.status(date, 'verify');
  await release.status(date, 'verify');
  await pause();
  await pause();
  assert.equal(starts, 1);
  const result = await release.status(date, 'deployment');
  assert.equal(result.check.status, 'failed');
  assert.equal(result.remote?.status, 'unavailable');
  assert.equal(result.key, undefined);
  fs.writeFileSync(path.join(root, image.replace('00-00-00', '00-00-01')), 'extra');
  await assert.rejects(release.status(date, 'verify'), /Galerie abgleichen/);
});
