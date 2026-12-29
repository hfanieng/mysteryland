import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import sharp from 'sharp';
import { createSocialPack } from '../../scripts/event/social.ts';
import { createWorkspace, DraftConflict } from '../../scripts/social/workspace.ts';
import { isLocalRequest } from '../../scripts/dev/local-request.ts';
import { checkPublicBuild } from '../../scripts/social/check-public-build.ts';

async function workspaceFixture(context: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'social-workspace-'));
  context.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const event = path.join(root, 'src/content/docs/events/2027');
  const gallery = path.join(root, 'src/content/gallery/2027/02/21');
  fs.mkdirSync(event, { recursive: true }); fs.mkdirSync(gallery, { recursive: true });
  const source = '---\ntitle: Thundermother\nartist: [Thundermother]\npubDate: 2027-02-21\nstatus: scheduled\n---\n';
  const eventFile = path.join(event, '2027-02-21.mdx');
  fs.writeFileSync(eventFile, source);
  await sharp({ create: { width: 8, height: 8, channels: 3, background: '#fff' } }).jpeg().toFile(path.join(gallery, 'ticket.jpg'));
  const workspace = createWorkspace(root);
  const input = { lead: 'Eigener Text', images: ['ticket.jpg'], hashtags: [] };
  return { root, eventFile, source, workspace, input };
}

test('generating a social pack reads the event MDX exactly once', async context => {
  const { eventFile, workspace, input } = await workspaceFixture(context);
  const reads = context.mock.method(fs, 'readFileSync');
  const draft = await workspace.generate('2027-02-21', 'before', input);
  assert.equal(reads.mock.calls.filter(call => call.arguments[0] === eventFile).length, 1);
  assert.match(draft.posts.facebook.text, /Thundermother/);
  assert.ok(draft.posts.facebook.text.includes(input.lead));
});

test('phases stay separate, stale edits fail and changes invalidate approval', async context => {
  const { root, eventFile, source, workspace, input } = await workspaceFixture(context);
  let before = await workspace.generate('2027-02-21', 'before', input);
  const after = await workspace.generate('2027-02-21', 'after', input);
  assert.match(before.posts.facebook.text, /kommenden Konzert/);
  assert.match(after.posts.facebook.text, /Konzertbericht/);
  assert.notDeepEqual(before.posts.facebook.media, after.posts.facebook.media);
  await assert.rejects(workspace.generate('2027-02-21', 'before', input), /existiert/);
  const mutate = (action: string, extra = {}) => workspace.mutate('2027-02-21', 'before', { revision: before.revision, platform: 'facebook', action, ...extra })!;
  assert.throws(() => mutate('approve'), /Zielprofil/);
  before = mutate('save', { text: 'Kuratierter Text', account: 'Mein Profil', visibility: '' });
  before = mutate('approve');
  assert.ok(before.posts.facebook.approval);
  const oldRevision = before.revision;
  before = mutate('save', { text: 'Geänderter Text', account: 'Mein Profil', visibility: '' });
  assert.equal(before.posts.facebook.approval, null);
  assert.throws(() => mutate('record', { receipt: 'Beitrag online' }), /Freigabe/);
  assert.throws(() => mutate('approve', { revision: oldRevision }), /neu laden/);
  before = mutate('approve');
  fs.appendFileSync(workspace.mediaPath(before.posts.facebook.media[0]), 'changed');
  assert.throws(() => mutate('record', { receipt: 'Beitrag online' }), /Medien/);
  before = mutate('save', { text: 'Neu geprüft', account: 'Mein Profil', visibility: '' });
  before = mutate('approve');
  before = mutate('record', { receipt: 'https://facebook.com/example/posts/123' });
  assert.ok(before.posts.facebook.publication);
  assert.throws(() => mutate('save'), /unverändert/);
  assert.equal(workspace.read('2027-02-21', 'after')?.revision, after.revision);
  assert.equal(mutate('archive'), null);
  assert.equal(workspace.read('2027-02-21', 'before'), null);
  const history = path.join(root, '.social/2027-02-21/history');
  const archived = JSON.parse(fs.readFileSync(path.join(history, fs.readdirSync(history)[0]), 'utf8'));
  assert.ok(archived.posts.facebook.publication);
  assert.ok(fs.existsSync(workspace.mediaPath(archived.posts.facebook.media[0])));
  assert.equal(fs.readFileSync(eventFile, 'utf8'), source);
  assert.throws(() => workspace.mediaPath('../../package.json'), /Ungültiges Medium/);
});

test('local console rejects remote hosts, origins and missing mutation origin', () => {
  const request = (headers: Record<string, string>, address = '127.0.0.1', method = 'POST') => ({ headers, socket: { remoteAddress: address }, method });
  assert.equal(isLocalRequest(request({ host: 'localhost:4322', origin: 'http://localhost:4322' })), true);
  assert.equal(isLocalRequest(request({ host: '127.0.0.1:4322' }, '::1', 'GET')), true);
  assert.equal(isLocalRequest(request({ host: 'localhost:4322' })), false);
  assert.equal(isLocalRequest(request({ host: 'localhost:4322', origin: 'https://evil.example' })), false);
  assert.equal(isLocalRequest(request({ host: 'evil.example' }, '127.0.0.1', 'GET')), false);
  assert.equal(isLocalRequest(request({ host: 'localhost:4322' }, '192.168.1.2', 'GET')), false);
});

test('public build guard catches accidental console assets and references', context => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'social-dist-'));
  context.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'index.html'), '<h1>Event</h1>');
  assert.equal(checkPublicBuild(root), true);
  for (const route of ['/__intern/', '/__issue/', '/__social/', '/__media-import/']) {
    fs.writeFileSync(path.join(root, 'index.html'), `<a href="${route}">Werkzeug</a>`);
    assert.throws(() => checkPublicBuild(root), /Interne Inhalte/);
  }
});

test('concurrent workspaces render exactly one pack for the same event and phase', async context => {
  const { root, input } = await workspaceFixture(context);
  const renderPack = context.mock.fn(createSocialPack);
  const workspace = createWorkspace(root, renderPack);
  const results = await Promise.allSettled([workspace, createWorkspace(root, renderPack)].map((instance, index) =>
    instance.generate('2027-02-21', 'before', { ...input, lead: `Text ${index}` })));
  const saved = results.find(result => result.status === 'fulfilled');
  const rejected = results.find(result => result.status === 'rejected');
  assert.ok(saved && rejected?.reason instanceof DraftConflict);
  assert.equal(renderPack.mock.callCount(), 1);
  assert.deepEqual(workspace.read('2027-02-21', 'before'), saved.value);
  assert.equal(fs.readdirSync(path.join(root, '.social/packs')).length, 1);
  assert.ok(fs.existsSync(workspace.mediaPath(saved.value.posts.facebook.media[0])));
});

test('a failed render releases the reservation for a retry', async context => {
  const { root, workspace, input } = await workspaceFixture(context);
  const failing = createWorkspace(root, async () => { throw new Error('Renderfehler'); });
  await assert.rejects(failing.generate('2027-02-21', 'before', input), /Renderfehler/);
  const draft = await workspace.generate('2027-02-21', 'before', input);
  assert.deepEqual(workspace.read('2027-02-21', 'before'), draft);
});

test('a live renderer holds its phase until process death releases the reservation', async context => {
  const { root, workspace, input } = await workspaceFixture(context);
  const date = '2027-02-21';
  const moduleUrl = new URL('../../scripts/social/workspace.ts', import.meta.url);
  const child = spawn(process.execPath, ['--input-type=module', '-e', `
    import { createWorkspace } from ${JSON.stringify(moduleUrl.href)};
    const workspace = createWorkspace(process.argv[1], async () => {
      process.send('rendering');
      // Keep the pending render (and its SQLite handle) reachable until the child is killed.
      return new Promise(resolve => setTimeout(resolve, 60_000));
    });
    await workspace.generate(process.argv[2], 'before', JSON.parse(process.argv[3]));
  `, root, date, JSON.stringify(input)], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  const exited = once(child, 'exit');
  try {
    const [state] = await Promise.race([
      once(child, 'message', { signal: AbortSignal.timeout(10_000) }),
      exited.then(() => { throw new Error('Renderer exited before acquiring its reservation'); }),
    ]);
    assert.equal(state, 'rendering');
    await assert.rejects(workspace.generate(date, 'before', input), DraftConflict);
    await workspace.generate(date, 'after', input);
    assert.equal(child.kill('SIGKILL'), true);
    assert.deepEqual(await exited, [null, 'SIGKILL']);
    const draft = await workspace.generate(date, 'before', input);
    assert.deepEqual(workspace.read(date, 'before'), draft);
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await exited;
  }
});

test('throwback uses three photos between the year and closing cards only for Instagram', async context => {
  const { workspace, input } = await workspaceFixture(context);
  const throwback = {
    cards: ['A & B', 'Ticket', 'Vor der Show', 'Ein Lied bleibt', 'Für euch'].map(title => ({ title, subtitle: '<live>', footer: '' })),
    occasion: 'Tour',
    closing: ['Erinnerung', '', 'Danke', '', '', ''],
  };
  const date = '2027-02-21';
  const options = { ...input, throwback, images: Array(3).fill('ticket.jpg'), hashtags: ['Musik'] };
  await assert.rejects(workspace.generate(date, 'before', options), /Rückblick/);
  await assert.rejects(workspace.generate(date, 'after', { ...input, throwback }), /drei Bilder/);
  await assert.rejects(workspace.generate(date, 'after', {
    ...options, throwback: { ...throwback, occasion: 'W'.repeat(60) },
  }), /Karte 1/);
  const { posts } = await workspace.generate(date, 'after', options);
  assert.deepEqual(workspace.read(date, 'after')?.throwback, throwback);
  assert.equal(posts.instagram.text, 'Eigener Text\n\n#Musik');
  assert.equal(posts.facebook.media.length, 3);
  assert.equal(posts.whatsapp.media.length, 3);
  assert.deepEqual(posts.instagram.media.map(file => path.basename(file)), ['01.jpg', '02.jpg', '03.jpg', '04.jpg', '05.jpg']);
  for (const file of posts.instagram.media) {
    const { width, height } = await sharp(workspace.mediaPath(file)).metadata();
    assert.deepEqual([width, height], [1080, 1350]);
  }
});

test('story exports stay separate from feed and reject stale edits and invalid cards', async context => {
  const { workspace, input } = await workspaceFixture(context);
  const date = '2027-02-21';
  const feed = await workspace.generate(date, 'before', input);
  const card = { image: 'ticket.jpg', text: 'Rock & Roll <live>', hashtags: ['Düsseldorf'] };
  const save = (cards: unknown[], revision?: string) => workspace.saveStory(date, 'before', { cards, revision });
  const first = await save([card]);
  assert.deepEqual(first.cards[0].hashtags, ['#Düsseldorf']);
  const meta = await sharp(workspace.mediaPath(first.media[0])).metadata();
  assert.deepEqual([meta.width, meta.height, meta.format], [1080, 1920, 'jpeg']);
  assert.equal(workspace.detail(date, 'after').story, null);
  await assert.rejects(save([card]), DraftConflict);
  await assert.rejects(save([{ ...card, image: '../ticket.jpg' }], first.revision), /Galeriebild/);
  await assert.rejects(save([{ ...card, hashtags: ['#bad!'] }], first.revision), /Hashtags/);
  await assert.rejects(save([{ ...card, text: ' ' }], first.revision), /Text/);
  assert.deepEqual(workspace.detail(date, 'before').story, first);
  const next = await save([{ ...card, text: 'Gleich geht’s los!', hashtags: [] }], first.revision);
  assert.notEqual(first.revision, next.revision);
  assert.deepEqual(workspace.detail(date, 'before').story, next);
  assert.equal(workspace.read(date, 'before')?.revision, feed.revision);
});

test('Story schützt gespeicherte Motive bei gleichem Dateinamen und prüft die explizite Bestätigung', async t => {
  const { root, workspace } = await workspaceFixture(t);
  const date = '2027-02-21';
  const cards = [{ image: 'ticket.jpg', text: 'Plakat', hashtags: [] }];
  const first = await workspace.saveStory(date, 'before', { cards });
  const source = path.join(root, 'src/content/gallery/2027/02/21/ticket.jpg');
  const replace = (background: string) => sharp({ create: { width: 8, height: 8, channels: 3, background } }).jpeg().toFile(source);
  const save = (confirmed?: Record<string, string>) =>
    workspace.saveStory(date, 'before', { cards, revision: first.revision, confirmed });
  await replace('red');
  await assert.rejects(save(), DraftConflict);
  const changed = workspace.detail(date, 'before').changedSources;
  assert.ok(changed['ticket.jpg']);
  await replace('blue');
  await assert.rejects(save(changed), DraftConflict);
  assert.deepEqual(workspace.detail(date, 'before').story, first);
  const next = await save(workspace.detail(date, 'before').changedSources);
  assert.notEqual(next.revision, first.revision);
  assert.deepEqual(workspace.detail(date, 'before').changedSources, {});
});

test('Story ohne bisherige Prüfsumme benötigt eine einmalige Motivbestätigung', async t => {
  const { root, workspace } = await workspaceFixture(t);
  const date = '2027-02-21';
  const cards = [{ image: 'ticket.jpg', text: 'Ticket', hashtags: [] }];
  const first = await workspace.saveStory(date, 'before', { cards });
  fs.writeFileSync(path.join(root, '.social', date, 'story-before.json'), JSON.stringify({ ...first, sources: undefined }));
  const input = { revision: first.revision, cards };
  await assert.rejects(workspace.saveStory(date, 'before', input), DraftConflict);
  const confirmed = workspace.detail(date, 'before').changedSources;
  await workspace.saveStory(date, 'before', { ...input, confirmed });
  assert.deepEqual(workspace.detail(date, 'before').changedSources, {});
});
