import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { isEventDate, nextEventDay } from '../../src/lib/event-date.ts';
import { readGalleryMetadata } from '../../src/lib/photo-credit.ts';
import { eventFilePath, galleryDirectory, galleryFiles } from '../lib/event-files.ts';
import { readEventRevision } from '../lib/write-event-revision.ts';
import { importMedia, timestamp, type MediaImportEntry } from '../event/media.ts';
import { resolveConflicts, type Conflict, type Decision } from './media-resolution.ts';

const sidecar = (file: string) => file.replace(/\.[^.]+$/, '.md');
function fingerprint(file: string) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return;
  if (!stat.isFile()) throw new Error('Kein reguläres Bild oder Dokument: ' + path.basename(file));
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

export function inspectConflicts(plan: MediaImportEntry[], galleryRoot: string, eventsRoot: string) {
  const groups = new Map<string, Conflict>();
  // Index once per affected event. The filename may have been shifted by a previous import.
  const indexes = new Map<string, { target: string; capture: string; motif?: string }[]>();
  const byTime = new Map<string, string[]>();
  function inventory(date: string) {
    const cached = indexes.get(date);
    if (cached) return cached;
    const directory = galleryDirectory(galleryRoot, date);
    const next = nextEventDay(date);
    const images = galleryFiles(directory)
      .filter(name => /^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.(jpg|webp|png)$/.test(name) && (name.startsWith(date) || name.startsWith(next)))
      .map(name => {
        const metadata = readGalleryMetadata(fs.readFileSync(path.join(directory, name)));
        return { target: date.replaceAll('-', '/') + '/' + name,
          capture: timestamp(metadata?.capturedAt), motif: metadata?.motif };
      });
    for (const image of images) {
      const key = sidecar(image.target);
      const names = byTime.get(key) ?? [];
      names.push(image.target);
      byTime.set(key, names);
    }
    indexes.set(date, images);
    return images;
  }
  // The numeric stem also owns the optional Markdown sidecar, regardless of image format.
  const reserved = new Set(plan.flatMap(entry => entry.target ? [sidecar(entry.target)] : []));
  const hashes = new Map<string, string | undefined>();
  for (const entry of plan) {
    const { target, event: { date } } = entry;
    if (!entry.reason || !target || !date || !isEventDate(date)) continue;
    const file = path.join(galleryRoot, target);
    let group = groups.get(target);
    if (!group) {
      inventory(date);
      const digest = fingerprint(file);
      group = { existing: !!digest, slots: digest ? [target] : [], replacements: [] };
      groups.set(target, group);
      hashes.set(file, digest);
      if (digest) {
        hashes.set(sidecar(file), fingerprint(sidecar(file)));
        const mdx = eventFilePath(eventsRoot, date);
        if (!hashes.has(mdx)) hashes.set(mdx, fingerprint(mdx));
      }
    }
    const last = group.slots.at(-1) ?? target;
    const time = last.split('_').at(-1)!.split('.')[0].replaceAll('-', ':');
    const sortingDay = entry.followingDay ?? date;
    const next = new Date(sortingDay + 'T' + time + 'Z');
    while (Number.isFinite(next.getTime())) {
      next.setUTCSeconds(next.getUTCSeconds() + 1);
      const iso = next.toISOString();
      if (!iso.startsWith(sortingDay)) break;
      const slot = target.replace(/_\d\d-\d\d-\d\d\./, '_' + iso.slice(11, 19).replaceAll(':', '-') + '.');
      const occupants = byTime.get(sidecar(slot)) ?? [];
      if (occupants.length) {
        if (!group.existing) continue;
        // Ambiguous shared sidecars must never be reassigned automatically.
        if (occupants.length > 1) break;
        const occupied = occupants[0];
        const dest = path.join(galleryRoot, occupied);
        // A later original must move with the queue, not be overtaken by an earlier one.
        (group.occupied ??= []).push(occupied);
        if (!hashes.has(dest)) {
          hashes.set(dest, fingerprint(dest));
          hashes.set(sidecar(dest), fingerprint(sidecar(dest)));
        }
        continue;
      }
      const dest = path.join(galleryRoot, slot);
      if (reserved.has(sidecar(slot)) || fs.existsSync(dest) || fs.existsSync(sidecar(dest))) continue;
      reserved.add(sidecar(slot));
      group.slots.push(slot);
      break;
    }
  }
  const files = plan.map(entry => {
    const { target, event: { date } } = entry;
    const group = entry.reason && target ? groups.get(target) : undefined;
    if (!group?.existing || !target || !date) return { ...entry, conflict: group };
    const capture = entry.capture || path.parse(target).name;
    const replacements = inventory(date)
      .filter(image => image.target === target || (image.capture === capture && path.extname(image.target) === path.extname(target)))
      .map(({ target, motif }) => {
        const file = path.join(galleryRoot, target);
        if (!hashes.has(file)) {
          hashes.set(file, fingerprint(file));
          hashes.set(sidecar(file), fingerprint(sidecar(file)));
        }
        return { target, motif };
      });
    return { ...entry, conflict: { ...group, replacements } };
  });
  const revision = createHash('sha256').update(JSON.stringify([files, [...hashes]])).digest('hex');
  return { files, revision, hashes, galleryRoot, eventsRoot };
}

export function applyResolutions(state: ReturnType<typeof inspectConflicts>, date: string,
  decisions: Decision[], backupRoot: string) {
  const { files, galleryRoot, eventsRoot, hashes } = state;
  const candidates = files.filter(file => file.event.date === date);
  const steps = resolveConflicts(candidates, decisions);
  if (!steps.length) throw new Error('Keine Konflikte ausgewählt.');
  const absolute = (target: string) => path.join(galleryRoot, target);
  const document = eventFilePath(eventsRoot, date);
  const mdx = hashes.get(document) ? readEventRevision(document) : undefined;
  let updated = mdx?.original;
  fs.mkdirSync(backupRoot, { recursive: true });
  const backup = fs.mkdtempSync(path.join(backupRoot, 'import-'));
  const undo: (() => void)[] = [];
  function preserve(file: string) {
    const saved = path.join(backup, path.basename(file));
    fs.renameSync(file, saved);
    undo.push(() => fs.linkSync(saved, file));
    if (fingerprint(saved) !== hashes.get(file)) throw new Error('Bestand wurde geändert.');
    return saved;
  }
  function track(file: string) {
    const inode = fs.statSync(file).ino;
    undo.push(() => {
      if (fs.statSync(file).ino === inode) fs.unlinkSync(file);
    });
  }
  try {
    // Free later destinations first. Each MDX path is rewritten exactly once.
    for (const step of [...steps].reverse()) {
      if (step.action !== 'keep' && step.action !== 'replace') continue;
      if (step.action === 'keep' && step.target === step.original) continue;
      const old = absolute(step.original);
      const dest = absolute(step.target);
      const saved = preserve(old);
      if (step.action === 'keep') {
        fs.copyFileSync(saved, dest, fs.constants.COPYFILE_EXCL);
        track(dest);
      }
      if (old === dest) continue;
      if (hashes.get(sidecar(old))) {
        const previous = fs.readFileSync(preserve(sidecar(old)), 'utf8');
        fs.writeFileSync(sidecar(dest), previous.replaceAll(path.basename(old), path.basename(dest)), { flag: 'wx' });
        track(sidecar(dest));
      }
      updated = updated?.replaceAll('gallery/' + step.original, 'gallery/' + step.target);
    }
    const selected = steps.filter(step => step.action !== 'keep').map(step => {
      const entry = candidates.find(file => file.name === step.name)!;
      return { ...entry, target: step.target, targetFile: absolute(step.target), reason: undefined,
        dateSource: entry.dateSource! };
    });
    const result = importMedia(selected);
    for (const entry of result.imported) {
      undo.push(() => {
        fs.linkSync(entry.targetFile, entry.sourceFile);
        fs.unlinkSync(entry.targetFile);
      });
    }
    if (result.skipped.length) throw new Error(result.skipped[0].reason);
    if (mdx && updated !== undefined && updated !== mdx.original) {
      fs.writeFileSync(path.join(backup, path.basename(document)), mdx.original, { flag: 'wx' });
      mdx.save(updated);
    }
    return { ...result, backup };
  } catch (error) {
    const failed = undo.reverse().filter(restore => {
      try { restore(); return false; } catch { return true; }
    });
    if (failed.length) throw new Error('Wiederherstellung unvollständig. Sicherung prüfen: ' + backup);
    throw error;
  }
}
