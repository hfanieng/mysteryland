import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { planMediaImport } from '../../scripts/event/media.ts';
import { applyResolutions, inspectConflicts } from '../../scripts/dev/media-conflicts.ts';
import { resolveConflicts, type Decision } from '../../scripts/dev/media-resolution.ts';

const date = '2026-12-25';
const poster = 'Plakat.jpeg';
const invitation = 'Einladung.jpeg';
const ticket = 'Ticket.jpeg';
const midnight = '2026/12/25/2026-12-25_00-00-00.jpg';
const shifted = '2026/12/25/2026-12-25_00-00-01.jpg';
const decisions: Decision[] = [
  { name: ticket, action: 'replace', original: '2026/12/25/2026-12-25_19-00-00.jpg' },
  { name: invitation, action: 'replace', original: midnight },
  { name: poster, action: 'before' },
];

function fixture(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'media-conflicts-'));
  t.after(() => fs.rmSync(root, { force: true, recursive: true }));
  const inboxDir = path.join(root, 'inbox');
  const dir = path.join(root, '2026/12/25');
  const file = (time: string) => path.join(dir, date + '_' + time + '.jpg');
  const first = file('00-00-00');
  const second = file('00-00-01');
  const last = file('19-00-00');
  const mdx = path.join(root, '2026', date + '.mdx');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(inboxDir);
  fs.writeFileSync(first, 'Alte Einladung');
  fs.writeFileSync(last, 'Altes Ticket');
  fs.writeFileSync(first.replace('.jpg', '.md'), 'filename: "' + path.basename(first) + '"');
  fs.writeFileSync(mdx, "import invitation from '../../../gallery/2026/12/25/" + path.basename(first) + "';");
  for (const name of [poster, invitation, ticket]) fs.writeFileSync(path.join(inboxDir, name), name);
  const inspect = () => inspectConflicts(planMediaImport({ inboxDir, galleryRoot: root, exiftool: '' },
    (_, files) => files.map(SourceFile => ({
      SourceFile, DateTimeOriginal: '2026:12:25 ' + (SourceFile.endsWith(ticket) ? '19:00:00' : '00:00:00'),
    }))), root, root);
  const state = inspect();
  const apply = (choices = decisions) => applyResolutions(state, date, choices, path.join(root, 'backup'));
  return { inspect, state, apply, mdx, first, second, last, inboxDir };
}

test('Plakat zuerst, Einladung mit ihren Verweisen danach, Ticket zuletzt und beide Originale gesichert', t => {
  const { apply, first, second, last, mdx, inboxDir } = fixture(t);
  const { backup } = apply();
  assert.deepEqual([first, second, last].map(file => fs.readFileSync(file, 'utf8')), [poster, invitation, ticket]);
  assert.match(fs.readFileSync(mdx, 'utf8'), /00-00-01.jpg/);
  assert.match(fs.readFileSync(second.replace('.jpg', '.md'), 'utf8'), /00-00-01.jpg/);
  assert.deepEqual(fs.readdirSync(inboxDir), []);
  assert.equal(fs.readFileSync(path.join(backup, path.basename(first)), 'utf8'), 'Alte Einladung');
  assert.equal(fs.readFileSync(path.join(backup, path.basename(last)), 'utf8'), 'Altes Ticket');
});

test('Vorschau erkennt geänderten Bestand und verhindert zwei Ersetzungen oder unbekannte Quellen', t => {
  const { inspect, state, first, apply } = fixture(t);
  assert.throws(() => apply([{ name: poster, action: 'replace', original: midnight }, decisions[1]]), /nur eine/);
  assert.throws(() => apply([{ name: '../test', action: 'before' }]), /Ungültige/);
  fs.writeFileSync(first, 'neu');
  assert.notEqual(inspect().revision, state.revision);
  assert.throws(() => apply(), /geändert/);
  assert.equal(fs.readFileSync(first, 'utf8'), 'neu');
});

test('Fehler beim Einfügen stellt Galerie, Begleitdatei und Inbox wieder her', t => {
  const { apply, second, first, last, inboxDir } = fixture(t);
  fs.writeFileSync(second, 'Fremdes Bild');
  assert.throws(() => apply(), /vorhanden/);
  assert.equal(fs.readFileSync(second, 'utf8'), 'Fremdes Bild');
  assert.equal(fs.readFileSync(first, 'utf8'), 'Alte Einladung');
  assert.equal(fs.readFileSync(last, 'utf8'), 'Altes Ticket');
  assert.ok(fs.existsSync(first.replace('.jpg', '.md')));
  assert.equal(fs.readdirSync(inboxDir).length, 3);
});

test('Davor verschiebt die ganze Folge samt Verweisen und Begleitdateien ohne Überholen', t => {
  const { inspect, first, second, mdx, inboxDir } = fixture(t);
  fs.writeFileSync(second, 'Zweites Bild');
  fs.writeFileSync(second.replace('.jpg', '.md'), path.basename(second));
  fs.appendFileSync(mdx, "\nimport next from '../../../gallery/" + shifted + "';");
  const third = second.replace('01.jpg', '02.jpg');
  const state = inspect();
  const steps = resolveConflicts(state.files, [decisions[2]]);
  assert.deepEqual(steps.map(step => step.target), [midnight, shifted, shifted.replace('01.jpg', '02.jpg')]);
  applyResolutions(state, date, [decisions[2]], path.join(inboxDir, '../backup'));
  assert.deepEqual([first, second, third].map(f => fs.readFileSync(f, 'utf8')), [poster, 'Alte Einladung', 'Zweites Bild']);
  assert.match(fs.readFileSync(mdx, 'utf8'), /invitation .*00-00-01.jpg';\nimport next .*00-00-02.jpg/);
  assert.match(fs.readFileSync(second.replace('.jpg', '.md'), 'utf8'), /00-00-01.jpg/);
  assert.equal(fs.readFileSync(third.replace('.jpg', '.md'), 'utf8'), path.basename(third));
});

test('Danach bleibt vor dem nächsten Bestandsbild, Änderungen daran entwerten die Vorschau', t => {
  const { inspect, second } = fixture(t);
  fs.writeFileSync(second, 'Zweites Bild');
  const state = inspect();
  const steps = resolveConflicts(state.files, [{ name: poster, action: 'after' }]);
  assert.deepEqual(steps.map(step => step.action), ['keep', 'after', 'keep']);
  fs.writeFileSync(second, 'Neues Bild');
  assert.notEqual(inspect().revision, state.revision);
});

test('Gleiche Aufnahmezeit: nur das ausdrücklich gewählte, verschobene Motiv ersetzen', async t => {
  const { inspect, first, second, last, mdx, inboxDir } = fixture(t);
  const { default: sharp } = await import('sharp');
  const writeImage = (file: string, background: string, time = '00:00:00') =>
    sharp({ create: { width: 8, height: 8, channels: 3, background } })
      .withExif({ IFD2: { DateTimeOriginal: '2026:12:25 ' + time } }).jpeg().toFile(file);
  await writeImage(first, 'red');
  await writeImage(second, 'blue');
  await writeImage(last, 'green', '19:00:00');
  const before = fs.readFileSync(first);
  const report = fs.readFileSync(mdx);
  const state = inspect();
  const options = state.files.find(item => item.name === invitation)!.conflict!.replacements;
  assert.deepEqual(options.map(item => item.target), [midnight, shifted]);
  const chosen: Decision = { name: invitation, action: 'replace', original: shifted };
  const apply = (items: Decision[]) => applyResolutions(state, date, items, path.join(inboxDir, '../backup'));
  assert.throws(() => apply([{ name: invitation, action: 'replace' }]), /Motiv/);
  assert.throws(() => apply([{ ...chosen, original: decisions[0].original }]), /Motiv/);
  assert.throws(() => apply([chosen, { ...chosen, name: poster }]), /nur eine/);
  const old = fs.readFileSync(second);
  await writeImage(second, 'yellow');
  assert.notEqual(state.revision, inspect().revision);
  fs.writeFileSync(second, old);
  const { backup } = apply([chosen]);
  assert.deepEqual(fs.readFileSync(first), before);
  assert.equal(fs.readFileSync(second, 'utf8'), invitation);
  assert.deepEqual(fs.readFileSync(path.join(backup, path.basename(second))), old);
  assert.deepEqual(fs.readFileSync(mdx), report);
  assert.ok(fs.existsSync(path.join(inboxDir, poster)));
});

test('Einfügen erhält auch die Reihenfolge und Dateitypen bei JPG vor PNG', t => {
  const { inspect, second, inboxDir, first } = fixture(t);
  const png = second.replace('.jpg', '.png');
  fs.writeFileSync(png, 'PNG');
  applyResolutions(inspect(), date, [decisions[2]], path.join(inboxDir, '../backup'));
  assert.equal(fs.readFileSync(first, 'utf8'), poster);
  assert.equal(fs.readFileSync(second, 'utf8'), 'Alte Einladung');
  assert.equal(fs.readFileSync(png.replace('01.png', '02.png'), 'utf8'), 'PNG');
  assert.equal(fs.existsSync(png), false);
});
