// src/scripts/event/media.mjs
// Moves images from the gallery inbox into YYYY/MM/DD directories.
// Target filenames are generated as YYYY-MM-DD_HH-MM-SS.ext.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadEnv, runCapture } from '../lib/core.mjs';

export function mediaImportPaths(root = process.cwd()) {
  loadEnv(path.resolve(root, '.env'));
  const galleryRoot = path.resolve(root, process.env.GALLERY_ROOT || 'src/content/gallery');
  const inboxDir = path.resolve(root, process.env.GALLERY_INBOX || path.join(galleryRoot, 'inbox'));
  const exiftool = process.env.EXIFTOOL_PATH
    || ['/opt/homebrew/bin/exiftool', '/usr/local/bin/exiftool'].find(candidate => fs.existsSync(candidate))
    || 'exiftool';
  return { galleryRoot, inboxDir, exiftool };
}

function timestamp(raw) {
  const match = String(raw || '').match(
    /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/,
  );
  return match
    ? `${match[1]}-${match[2]}-${match[3]}_${match[4]}-${match[5]}-${match[6]}`
    : '';
}

function timestampFromFilename(file) {
  const match = path.basename(file).match(
    /^(\d{4}-\d{2}-\d{2})[ _](\d{2}-\d{2}-\d{2})/,
  );
  return match ? `${match[1]}_${match[2]}` : '';
}

function timestampFromTitle(meta) {
  const title = [meta.ObjectName, meta.Title, meta.Headline]
    .flat()
    .find((value) => String(value || '').trim());
  const match = String(title || '').match(/^(\d{2})\.(\d{2})\.(\d{4})\s*[-–—]/);
  return match ? `${match[3]}-${match[2]}-${match[1]}_00-00-00` : '';
}

function mediaTimestamp(meta) {
  const fromFilename = timestampFromFilename(meta.SourceFile);
  if (fromFilename) return { value: fromFilename, source: 'filename' };

  const candidates = [
    ['DateTimeOriginal', meta.DateTimeOriginal],
    ['SubSecDateTimeOriginal', meta.SubSecDateTimeOriginal],
    ['ContentCreateDate', meta.ContentCreateDate],
    ['CreationDate', meta.CreationDate],
  ];

  for (const [source, value] of candidates) {
    const result = timestamp(value);
    if (result) return { value: result, source };
  }

  const fromTitle = timestampFromTitle(meta);
  return fromTitle ? { value: fromTitle, source: 'title' } : null;
}

function normalizedExtension(meta) {
  const extension = String(
    meta.FileTypeExtension || path.extname(meta.SourceFile).slice(1),
  ).toLocaleLowerCase('en-US');
  return extension === 'jpeg' ? 'jpg' : extension;
}

export function inboxImages(inboxDir) {
  return fs.readdirSync(inboxDir, { withFileTypes: true })
    .filter(entry => entry.isFile() && /\.(jpe?g|png|webp)$/i.test(entry.name))
    .map(entry => path.join(inboxDir, entry.name))
    .sort();
}

function readImageMetadata(exiftool, imageFiles) {
  try {
    return JSON.parse(runCapture(exiftool, [
      '-j',
      '-FileTypeExtension',
      '-DateTimeOriginal',
      '-SubSecDateTimeOriginal',
      '-ContentCreateDate',
      '-CreationDate',
      '-IPTC:ObjectName',
      '-XMP-dc:Title',
      '-IPTC:Headline',
      ...imageFiles,
    ]));
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
    throw new Error('ExifTool wurde nicht gefunden. Installiere es mit brew install exiftool oder setze EXIFTOOL_PATH.');
  }
}

export function planMediaImport({ galleryRoot, inboxDir, exiftool }, readMetadata = readImageMetadata) {
  if (!fs.existsSync(inboxDir)) throw new Error(`Gallery inbox not found: ${inboxDir}`);
  const files = inboxImages(inboxDir);
  if (files.length === 0) return [];

  const metadata = new Map(readMetadata(exiftool, files).map(meta => [path.resolve(meta.SourceFile), meta]));
  const reservedTargets = new Set();
  return files.map(sourceFile => {
    const { ino, size, mtimeMs } = fs.statSync(sourceFile);
    const entry = { sourceFile, name: path.basename(sourceFile), ino, size, mtimeMs };
    const meta = metadata.get(sourceFile) ?? { SourceFile: sourceFile };
    const date = mediaTimestamp(meta);
    const extension = normalizedExtension(meta);

    if (!date) return { ...entry, reason: 'Kein Aufnahmedatum ermittelbar.' };
    if (!['jpg', 'png', 'webp'].includes(extension)) {
      return { ...entry, reason: `Bildformat nicht unterstützt (${extension || 'unbekannt'}).` };
    }

    const [eventDate] = date.value.split('_');
    const target = `${eventDate.replaceAll('-', '/')}/${date.value}.${extension}`;
    const targetFile = path.join(galleryRoot, target);
    if (fs.existsSync(targetFile) || reservedTargets.has(targetFile)) {
      return { ...entry, target, reason: 'Zieldatei bereits vorhanden oder eingeplant.' };
    }

    reservedTargets.add(targetFile);
    return { ...entry, target, targetFile, dateSource: date.source };
  });
}

export function importMedia(plan) {
  const imported = [];
  const skipped = [];

  for (const entry of plan) {
    if (entry.reason) {
      skipped.push(entry);
      continue;
    }
    try {
      fs.mkdirSync(path.dirname(entry.targetFile), { recursive: true });
      fs.copyFileSync(entry.sourceFile, entry.targetFile, fs.constants.COPYFILE_EXCL);
      try {
        fs.unlinkSync(entry.sourceFile);
      } catch (error) {
        fs.unlinkSync(entry.targetFile);
        throw error;
      }
      imported.push(entry);
    } catch (error) {
      skipped.push({ ...entry, reason: error?.code === 'EEXIST'
        ? 'Zieldatei bereits vorhanden.'
        : `Datei konnte nicht verschoben werden (${error?.code || 'unbekannter Fehler'}).` });
    }
  }
  return { imported, skipped };
}

function run() {
  const paths = mediaImportPaths();
  const plan = planMediaImport(paths);
  if (!plan.length) {
    console.log(`No supported images found in ${paths.inboxDir}`);
    return;
  }

  const { imported, skipped } = importMedia(plan);
  for (const { name, target, dateSource } of imported) console.log(`${name} -> ${target} (${dateSource})`);
  for (const { name, reason } of skipped) console.error(`${name}: ${reason}`);
  if (skipped.length) {
    console.error(`Imported ${imported.length} image(s); ${skipped.length} file(s) remain in the inbox`);
    process.exitCode = 1;
  } else {
    console.log(`Imported ${imported.length} image(s) from ${paths.inboxDir}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    run();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
