import { eventIssues } from '../lib/event-issues.ts';
import { matchEventIssues } from '../lib/match-event-issues.ts';
// Moves images from the gallery inbox into YYYY/MM/DD directories.
// Target filenames are generated as YYYY-MM-DD_HH-MM-SS.ext.
import fs from 'node:fs';
import { nextEventDay } from '../../src/lib/event-date.ts';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadEnv, runCapture } from '../lib/core.ts';
import type { PhotosItem } from '../dev/photos-intake.ts';
import { ownPhotoCredit, type PhotoCredit } from '../../src/lib/photo-credit.ts';

type ExifValue = string | number | (string | number)[];

interface ExifMetadata {
  SourceFile: string;
  FileTypeExtension?: string;
  [tag: string]: ExifValue | undefined;
}

interface MediaImportPaths {
  overnight?: { date: string; until: string };
  galleryRoot: string;
  inboxDir: string;
  exiftool: string;
}

interface GalleryImage {
  kind: 'ticket' | 'photo';
  captureTime?: string;
  followingDay?: string;
  ticketFront?: boolean;
}

interface InboxEntry {
  sourceFile: string;
  name: string;
  ino: number;
  size: number;
  mtimeMs: number;
  metadata: [label: string, value: string][];
  camera: [label: string, value: string][];
  event: MediaEventData;
  galleryImage?: GalleryImage;
  capture?: string;
  followingDay?: string;
  credit?: PhotoCredit;
}

type DateSource = 'filename' | 'DateTimeOriginal' | 'SubSecDateTimeOriginal' | 'ContentCreateDate' | 'CreationDate' | 'title';
type MediaTimestamp = { value: string; source: DateSource };

interface MediaEventData {
  name?: string;
  city?: string;
  venue?: string;
  country?: string;
  category?: string;
  date?: string;
  year?: string;
  yearIssue?: string;
  imageTime?: string;
  price?: number;
  ticketFront: boolean;
  priceIssue?: string;
}

const eventCategories = ['Konzert', 'Festival', 'Lesung', 'Musical'];
const archiveCountries = ['Deutschland', 'Österreich'];

interface ImportableImage extends InboxEntry {
  target: string;
  targetFile: string;
  dateSource: DateSource;
  reason?: never;
}

interface SkippedImage extends InboxEntry {
  target?: string;
  dateSource?: DateSource;
  reason: string;
}

export type MediaImportEntry = ImportableImage | SkippedImage;

export function mediaImportPaths(root = process.cwd()): MediaImportPaths {
  loadEnv(path.resolve(root, '.env'));
  const galleryRoot = path.resolve(root, process.env.GALLERY_ROOT || 'src/content/gallery');
  const inboxDir = path.resolve(root, process.env.GALLERY_INBOX || path.join(galleryRoot, 'inbox'));
  const exiftool = process.env.EXIFTOOL_PATH
    || ['/opt/homebrew/bin/exiftool', '/usr/local/bin/exiftool'].find(candidate => fs.existsSync(candidate))
    || 'exiftool';
  return { galleryRoot, inboxDir, exiftool };
}

export function timestamp(raw: ExifValue | undefined) {
  const match = String(raw || '').match(
    /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/,
  );
  return match
    ? `${match[1]}-${match[2]}-${match[3]}_${match[4]}-${match[5]}-${match[6]}`
    : '';
}

function timestampFromFilename(file: string) {
  const match = path.basename(file).match(
    /^(\d{4}-\d{2}-\d{2})[ _](\d{2}-\d{2}-\d{2})/,
  );
  return match ? `${match[1]}_${match[2]}` : '';
}

function timestampFromTitle(meta: ExifMetadata) {
  const title = [meta.ObjectName, meta.Title, meta.Headline]
    .flat()
    .find((value) => String(value || '').trim());
  const match = String(title || '').match(/^(\d{2})\.(\d{2})\.(\d{4})\s*[-–—]/);
  return match ? `${match[3]}-${match[2]}-${match[1]}_00-00-00` : '';
}

function mediaTimestamp(meta: ExifMetadata): MediaTimestamp | null {
  const fromFilename = timestampFromFilename(meta.SourceFile);
  if (fromFilename) return { value: fromFilename, source: 'filename' };

  const candidates = [
    ['DateTimeOriginal', meta.DateTimeOriginal],
    ['SubSecDateTimeOriginal', meta.SubSecDateTimeOriginal],
    ['ContentCreateDate', meta.ContentCreateDate],
    ['CreationDate', meta.CreationDate],
  ] as const;

  for (const [source, value] of candidates) {
    const result = timestamp(value);
    if (result) return { value: result, source };
  }

  const fromTitle = timestampFromTitle(meta);
  return fromTitle ? { value: fromTitle, source: 'title' } : null;
}

function normalizedExtension(meta: ExifMetadata) {
  const extension = String(
    meta.FileTypeExtension || path.extname(meta.SourceFile).slice(1),
  ).toLocaleLowerCase('en-US');
  return extension === 'jpeg' ? 'jpg' : extension;
}

export function inboxImages(inboxDir: string) {
  return fs.readdirSync(inboxDir, { withFileTypes: true })
    .filter(entry => entry.isFile() && /\.(jpe?g|png|webp)$/i.test(entry.name))
    .map(entry => path.join(inboxDir, entry.name))
    .sort();
}

function readImageMetadata(exiftool: string, imageFiles: string[]): ExifMetadata[] {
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
      '-CreateDate',
      '-Description', '-Caption-Abstract', '-ImageDescription',
      '-Keywords', '-Subject',
      '-Location', '-Sub-location', '-City', '-State', '-Province-State',
      '-Country', '-Country-PrimaryLocationName', '-CountryCode', '-Country-PrimaryLocationCode',
      '-Creator', '-By-line', '-Artist', '-Copyright', '-CopyrightNotice', '-Rights',
      '-ImageWidth', '-ImageHeight',
      '-Make', '-Model', '-LensModel', '-LensID', '-FNumber', '-Aperture',
      '-ExposureTime', '-ShutterSpeed', '-ISO', '-FocalLength', '-FocalLengthIn35mmFormat',
      '-ExposureCompensation', '-Flash', '-ExposureProgram', '-MeteringMode', '-WhiteBalance',
      ...imageFiles,
    ]));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    throw new Error('ExifTool wurde nicht gefunden. Installiere es mit brew install exiftool oder setze EXIFTOOL_PATH.');
  }
}

function uniqueValues(...fields: (ExifValue | undefined)[]) {
  return [...new Set(fields.flat()
    .filter(value => value !== undefined)
    .map(value => String(value).trim())
    .filter(Boolean))];
}

function eventData(meta: ExifMetadata, importTimestamp: MediaTimestamp | null, keywords: string[], capture: string, issueDraft = false): MediaEventData {
  const descriptions = uniqueValues(meta.Description, meta['Caption-Abstract'], meta.ImageDescription);
  const location = descriptions
    .map(value => value.match(/^([^@\r\n]+)@([^@/\r\n]+)\/([^\r\n]+)$/)?.slice(1).map(part => part.trim()))
    .find(parts => parts?.every(Boolean));
  const [name, city, venue] = location ?? [];

  const taggedCategories = eventCategories.filter(category => keywords.includes(category));
  const taggedCountries = archiveCountries.filter(country => keywords.includes(country));
  const [country] = uniqueValues(meta.Country, meta['Country-PrimaryLocationName']);
  const [date, fileTime] = importTimestamp?.value.split('_') ?? [];
  const exifYear = capture.slice(0, 4);
  const taggedYears = keywords.filter(keyword => /^[1-9]\d{3}$/.test(keyword));
  const year = exifYear || (taggedYears.length === 1 ? taggedYears[0] : undefined);
  let yearIssue: string | undefined;
  if (exifYear && taggedYears.some(taggedYear => taggedYear !== exifYear)) {
    yearIssue = `EXIF-Aufnahmedatum: ${exifYear}. Jahres-Schlagwörter: ${taggedYears.join(', ')}.`;
  } else if (taggedYears.length > 1) {
    yearIssue = `Mehrere Jahres-Schlagwörter gefunden: ${taggedYears.join(', ')}.`;
  }

  const euroTags = keywords.filter(keyword => keyword.startsWith('€'));
  const [euroTag] = euroTags;
  const amount = euroTags.length === 1 ? euroTag.match(/^€\s*(\d+(?:[.,]\d{1,2})?)$/)?.[1] : undefined;
  const price = amount ? Number(amount.replace(',', '.')) : undefined;
  const tags = keywords.map(keyword => keyword.toLowerCase());
  const ticketCandidate = tags.includes('ticket')
    || !tags.some(tag => ['foto', 'plakat', 'flyer', 'running order'].includes(tag));
  const ticketFront = ticketCandidate && price !== undefined && Number.isFinite(price);
  const priceIssue = euroTags.length > 1
    ? 'Mehrere Euro-Schlagwörter gefunden.'
    : euroTag && !ticketFront ? 'Euro-Schlagwort enthält keinen lesbaren Preis.' : undefined;

  return {
    name,
    city,
    venue,
    country: country ?? (taggedCountries.length === 1 ? taggedCountries[0] : undefined),
    category: taggedCategories.length === 1 ? taggedCategories[0] : undefined,
    date,
    year,
    yearIssue,
    imageTime: importTimestamp?.source === 'title' ? undefined : fileTime?.replaceAll('-', ':'),
    price: ticketFront || issueDraft ? price : undefined,
    ticketFront,
    priceIssue: ticketCandidate ? priceIssue : undefined,
  };
}

export function readIssueImage(file: string, originalName: string, exiftool: string, photos?: PhotosItem) {
  const [meta] = readImageMetadata(exiftool, [file]);
  if (!meta || !['jpg', 'png', 'webp', 'heic', 'heif', 'tif', 'tiff'].includes(normalizedExtension(meta))) {
    throw new Error('Das Bildformat wird nicht unterstützt.');
  }
  meta.SourceFile = originalName;
  if (photos) {
    meta.Description = uniqueValues(photos.description || undefined, meta.Description);
    meta.Title = uniqueValues(photos.title || undefined, meta.Title);
    meta.Subject = uniqueValues(photos.keywords, meta.Subject);
  }
  const keywords = uniqueValues(meta.Keywords, meta.Subject);
  const capturedAt = [meta.SubSecDateTimeOriginal, meta.DateTimeOriginal, photos?.date].find(value => timestamp(value));
  const capture = timestamp(capturedAt);
  const event = eventData(meta, mediaTimestamp(meta), keywords, capture, true);
  const heading = event.name || uniqueValues(meta.Title, meta.ObjectName, meta.Headline)[0] || '';
  const datedHeading = heading.match(/^(\d{2})\.(\d{2})\.(\d{4})\s*[-–—]\s*(.*)$/);
  return {
    ...event,
    date: timestampFromTitle(meta).slice(0, 10) || (datedHeading && [datedHeading[3], datedHeading[2], datedHeading[1]].join('-')) || undefined,
    imageDate: capture.slice(0, 10) || undefined,
    capturedAt: capturedAt ? String(capturedAt) : undefined,
    name: datedHeading ? datedHeading[4] : heading,
    city: event.city || uniqueValues(meta.City)[0],
    venue: event.venue || uniqueValues(meta['Sub-location'], meta.Location)[0],
    metadata: previewMetadata(meta),
    keywords,
  };
}

function previewMetadata(meta: ExifMetadata): InboxEntry['metadata'] {
  const values = (...fields: (ExifValue | undefined)[]) => uniqueValues(...fields).join(', ');
  const fields: InboxEntry['metadata'] = [
    ['Aufnahmedatum', values(meta.SubSecDateTimeOriginal || meta.DateTimeOriginal)],
    ['Erstellungsdatum', values(meta.ContentCreateDate, meta.CreationDate, meta.CreateDate)],
    ['Titel', values(meta.ObjectName, meta.Title, meta.Headline)],
    ['Beschreibung', values(meta.Description, meta['Caption-Abstract'], meta.ImageDescription)],
    ['Stichwörter', values(meta.Keywords, meta.Subject)],
    ['Ort', values(meta.Location, meta['Sub-location'])],
    ['Stadt', values(meta.City)],
    ['Region', values(meta.State, meta['Province-State'])],
    ['Land', values(meta.Country, meta['Country-PrimaryLocationName'], meta.CountryCode, meta['Country-PrimaryLocationCode'])],
    ['Urheber', values(meta.Creator, meta['By-line'], meta.Artist)],
    ['Copyright', values(meta.Copyright, meta.CopyrightNotice, meta.Rights)],
    ['Bildgröße', meta.ImageWidth && meta.ImageHeight ? `${meta.ImageWidth} × ${meta.ImageHeight} px` : ''],
  ];
  return fields.filter(([, value]) => value);
}

function cameraMetadata(meta: ExifMetadata): InboxEntry['camera'] {
  const model = uniqueValues(meta.Model)[0];
  const make = uniqueValues(meta.Make)[0];
  const camera = model?.toLowerCase().startsWith(make?.toLowerCase() ?? '')
    ? model
    : [make, model].filter(Boolean).join(' ');
  const aperture = meta.FNumber ?? meta.Aperture;
  const exposure = meta.ExposureTime ?? meta.ShutterSpeed;
  const compensation = meta.ExposureCompensation;
  const fields: InboxEntry['camera'] = [
    ['Kamera / Scanner', camera || ''],
    ['Objektiv', uniqueValues(meta.LensModel ?? meta.LensID).join(', ')],
    ['Blende', aperture ? `ƒ/${String(aperture).replace('.', ',')}` : ''],
    ['Belichtungszeit', exposure ? `${exposure} s` : ''],
    ['ISO', uniqueValues(meta.ISO).join(', ')],
    ['Brennweite', uniqueValues(meta.FocalLength).join(', ')],
    ['Kleinbildäquivalent', uniqueValues(meta.FocalLengthIn35mmFormat).join(', ')],
    ['Belichtungskorrektur', compensation === undefined ? '' : `${compensation} EV`],
    ['Belichtungsprogramm', uniqueValues(meta.ExposureProgram).join(', ')],
    ['Belichtungsmessung', uniqueValues(meta.MeteringMode).join(', ')],
    ['Blitz', uniqueValues(meta.Flash).join(', ')],
    ['Weißabgleich', uniqueValues(meta.WhiteBalance).join(', ')],
  ];
  return fields.filter(([, value]) => value);
}

export function previewEventGalleries(plan: MediaImportEntry[]) {
  const groups = new Map<string, {
    date?: string;
    name?: string;
    city?: string;
    venue?: string;
    images: (GalleryImage & { name: string })[];
  }>();
  for (const entry of plan) {
    if (!entry.galleryImage) continue;
    const { date, name, city, venue } = entry.event;
    const key = JSON.stringify([date, name?.toLowerCase(), city?.toLowerCase(), venue?.toLowerCase()]);
    let group = groups.get(key);
    if (!group) {
      group = { date, name, city, venue, images: [] };
      groups.set(key, group);
    }
    group.images.push({ name: entry.name, ...entry.galleryImage });
  }

  return [...groups.values()].map(({ images, ...event }) => {
    const tickets = images.filter(image => image.kind === 'ticket');
    const fronts = tickets.filter(image => image.ticketFront);
    const photos = images.filter(image => image.kind === 'photo')
      .sort((a, b) => Number(!!a.followingDay) - Number(!!b.followingDay)
        || (a.captureTime ?? '99:99:99').localeCompare(b.captureTime ?? '99:99:99'));
    return {
      ...event,
      images: [...(fronts.length ? fronts : tickets), ...photos].map(({ name, kind, captureTime }) => ({
        name,
        caption: kind === 'photo' ? captureTime?.slice(0, 5) : undefined,
      })),
    };
  });
}

export function planMediaImport(
  { galleryRoot, inboxDir, exiftool, overnight }: MediaImportPaths,
  readMetadata = readImageMetadata,
): MediaImportEntry[] {
  if (!fs.existsSync(inboxDir)) throw new Error(`Gallery inbox not found: ${inboxDir}`);
  const files = inboxImages(inboxDir);
  if (files.length === 0) return [];

  const metadata = new Map(readMetadata(exiftool, files).map(meta => [path.resolve(meta.SourceFile), meta]));
  const next = overnight && nextEventDay(overnight.date);
  const reservedTargets = new Set<string>();
  return files.map(sourceFile => {
    const { ino, size, mtimeMs } = fs.statSync(sourceFile);
    const meta = metadata.get(sourceFile) ?? { SourceFile: sourceFile };
    const date = mediaTimestamp(meta);
    const capture = timestamp(meta.SubSecDateTimeOriginal) || timestamp(meta.DateTimeOriginal);
    const keywords = uniqueValues(meta.Keywords, meta.Subject);
    const event = eventData(meta, date, keywords, capture);
    const tags = keywords.map(keyword => keyword.toLowerCase());
    const kind = event.ticketFront || tags.includes('ticket') ? 'ticket' : tags.includes('foto') ? 'photo' : undefined;
    // The concert selects the folder. The original calendar day stays in the sortable filename.
    const followingDay = overnight && kind === 'photo' && event.date === next
      && event.imageTime && event.imageTime.slice(0, 5) <= overnight.until
      && !tags.some(tag => ['plakat', 'flyer', 'running order'].includes(tag)) ? next : undefined;
    if (overnight && followingDay) event.date = overnight.date;
    const entry: InboxEntry = {
      followingDay,
      sourceFile, name: path.basename(sourceFile), ino, size, mtimeMs, capture,
      metadata: previewMetadata(meta),
      camera: cameraMetadata(meta),
      event,
      credit: ownPhotoCredit(
        keywords,
        uniqueValues(meta.Creator, meta['By-line'], meta.Artist),
        uniqueValues(meta.Rights, meta.CopyrightNotice, meta.Copyright),
      ),
      galleryImage: kind ? {
        kind, followingDay, ticketFront: event.ticketFront,
        captureTime: capture.split('_')[1]?.replaceAll('-', ':') ?? (followingDay ? event.imageTime : undefined),
      } : undefined,
    };
    const extension = normalizedExtension(meta);

    if (!date) return { ...entry, reason: 'Kein Aufnahmedatum ermittelbar.' };
    if (!['jpg', 'png', 'webp'].includes(extension)) {
      return { ...entry, reason: `Bildformat nicht unterstützt (${extension || 'unbekannt'}).` };
    }

    const eventDate = event.date!;
    const target = `${eventDate.replaceAll('-', '/')}/${date.value}.${extension}`;
    const targetFile = path.join(galleryRoot, target);
    if (fs.existsSync(targetFile) || reservedTargets.has(targetFile)) {
      return { ...entry, target, dateSource: date.source, reason: 'Zieldatei bereits vorhanden oder eingeplant.' };
    }

    reservedTargets.add(targetFile);
    return { ...entry, target, targetFile, dateSource: date.source };
  });
}

export function importMedia(plan: MediaImportEntry[]) {
  const imported: ImportableImage[] = [];
  const skipped: SkippedImage[] = [];

  for (const entry of plan) {
    if (entry.reason !== undefined) {
      skipped.push(entry);
      continue;
    }
    try {
      fs.mkdirSync(path.dirname(entry.targetFile), { recursive: true });
      // Copy the original bytes so embedded EXIF, IPTC and XMP survive import.
      fs.copyFileSync(entry.sourceFile, entry.targetFile, fs.constants.COPYFILE_EXCL);
      try {
        fs.unlinkSync(entry.sourceFile);
      } catch (error) {
        fs.unlinkSync(entry.targetFile);
        throw error;
      }
      imported.push(entry);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      skipped.push({ ...entry, reason: code === 'EEXIST'
        ? 'Zieldatei bereits vorhanden.'
        : `Datei konnte nicht verschoben werden (${code || 'unbekannter Fehler'}).` });
    }
  }
  return { imported, skipped };
}

async function run() {
  const paths = mediaImportPaths();
  const plan = planMediaImport(paths);
  if (!plan.length) {
    console.log(`No supported images found in ${paths.inboxDir}`);
    return;
  }

  const issues = await eventIssues();
  for (const entry of plan) {
    const matches = matchEventIssues(entry.event, issues);
    console.log(entry.name, ...matches.map(({issue, confirmed}) => (confirmed ? 'Event-Issue: ' : 'Möglicher Treffer: ') + issue.url));
    if (!matches.length) console.log('Kein passendes Event-Issue gefunden.');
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
    await run();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
