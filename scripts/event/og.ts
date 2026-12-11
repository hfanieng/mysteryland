// Generates public Open Graph preview images for events from gallery images.
import { galleryDirectory, galleryFiles } from '../lib/event-files.ts';
import { isEventDate } from '../../src/lib/event-date.ts';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readExportImage, writeFramedImage } from '../lib/image-export.ts';

const DEFAULT_GALLERY_ROOT = './src/content/gallery';
const DEFAULT_OG_ROOT = './public/og/events';

export function eventOgPublicPath(eventDate: string) {
  const year = String(eventDate || '').slice(0, 4);
  return `/og/events/${year}/${eventDate}.jpg`;
}

export function eventOgFilePath(eventDate: string, ogRoot = DEFAULT_OG_ROOT) {
  const year = String(eventDate || '').slice(0, 4);
  return path.join(ogRoot, year, `${eventDate}.jpg`);
}

export function firstEventImage(eventDate: string, galleryRoot = DEFAULT_GALLERY_ROOT) {
  const galleryDir = galleryDirectory(galleryRoot, eventDate);
  const image = galleryFiles(galleryDir).find(name => !/_05_[A-Z0-9]+/i.test(name));
  return image ? path.join(galleryDir, image) : '';
}

export async function createEventOgImage({
  eventDate = '',
  sourceImage = '',
  galleryRoot = DEFAULT_GALLERY_ROOT,
  ogRoot = DEFAULT_OG_ROOT,
} = {}) {
  if (!isEventDate(eventDate)) {
    throw new Error('eventDate must use YYYY-MM-DD');
  }

  const source = sourceImage || firstEventImage(eventDate, galleryRoot);
  if (!source) {
    throw new Error(`No source image found for ${eventDate}`);
  }
  if (!fs.existsSync(source)) {
    throw new Error(`Source image does not exist: ${source}`);
  }

  const target = eventOgFilePath(eventDate, ogRoot);
  fs.mkdirSync(path.dirname(target), { recursive: true });

  await writeFramedImage(await readExportImage(source), target, {
    width: 1200, height: 630, padding: 40, quality: 82,
  });

  return {
    filePath: target,
    publicPath: eventOgPublicPath(eventDate),
    sourceImage: source,
  };
}

const isCli = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

if (isCli) {
  const eventDate = process.argv[2] || '';
  const sourceImage = process.argv[3] || '';

  if (!isEventDate(eventDate)) {
    console.error('Usage: npm run event:og -- YYYY-MM-DD [source-image]');
    process.exit(1);
  }

  try {
    const result = await createEventOgImage({ eventDate, sourceImage });
    console.log(`Created ${result.filePath} from ${result.sourceImage}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
