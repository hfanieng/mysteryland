// Generates social-media export images for upcoming events.
import { galleryDirectory, galleryFiles } from '../lib/event-files.ts';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { replaceExportDirectory } from '../lib/export-directory.ts';
import { berlinDate, isEventDate, isCurrentOrFutureEvent } from '../../src/lib/event-date.ts';
import { eventDateFromFile, listMdxFiles, readFrontmatter } from '../lib/frontmatter.ts';
import { socialImageFormats } from './social-image-formats.ts';
import { readExportImage, writeFramedImage } from '../lib/image-export.ts';

const DEFAULT_EVENTS_ROOT = './src/content/docs/events';
const DEFAULT_GALLERY_ROOT = './src/content/gallery';
const DEFAULT_OUTBOX_ROOT = './src/content/gallery/outbox';

const eventsRoot = process.env.EVENTS_ROOT || DEFAULT_EVENTS_ROOT;
const galleryRoot = process.env.GALLERY_ROOT || DEFAULT_GALLERY_ROOT;
const outboxRoot = process.env.GALLERY_OUTBOX || DEFAULT_OUTBOX_ROOT;

function eventImages(eventDate: string) {
  const directory = galleryDirectory(galleryRoot, eventDate);
  return galleryFiles(directory).map(name => path.join(directory, name));
}

function outputName(eventDate: string, sourceImage: string) {
  const baseName = path.basename(sourceImage, path.extname(sourceImage));
  return `${baseName.startsWith(eventDate) ? baseName : `${eventDate}_${baseName}`}.jpg`;
}

function keepOtherDates(staged: string, onlyDate: string) {
  if (!fs.existsSync(outboxRoot)) return;
  fs.cpSync(outboxRoot, staged, {
    recursive: true,
    verbatimSymlinks: true,
    mode: fs.constants.COPYFILE_FICLONE,
    filter(source) {
      const relative = path.relative(outboxRoot, source);
      if (relative === onlyDate) return false;
      const [channel, filename] = relative.split(path.sep);
      return !(socialImageFormats.some(format => format.outboxName === channel) && filename?.startsWith(onlyDate));
    },
  });
}

function readEvents(onlyDate: string, today: string) {
  return listMdxFiles(eventsRoot)
    .map(file => {
      const data = readFrontmatter(file)?.data ?? {};
      const eventDate = eventDateFromFile(file, data.pubDate);
      return { filePath: file, eventDate, status: data.status, pubDate: data.pubDate || eventDate, title: data.title || eventDate };
    })
    .filter(event => {
      if (onlyDate) return event.eventDate === onlyDate;
      const status = String(event.status ?? '').trim().toLowerCase();
      return !['completed', 'cancelled'].includes(status) && isCurrentOrFutureEvent(event.pubDate, today);
    })
    .sort((a, b) => a.eventDate.localeCompare(b.eventDate));
}

export async function createEventOutboxImages({
  onlyDate = '',
  today = process.env.TODAY || berlinDate(),
} = {}) {
  if (onlyDate && !isEventDate(onlyDate)) {
    throw new Error('eventDate must use YYYY-MM-DD');
  }

  const events = readEvents(onlyDate, today);

  return replaceExportDirectory(outboxRoot, async staged => {
    const results = [];
    const skipped = [];

    if (onlyDate) keepOtherDates(staged, onlyDate);
    fs.writeFileSync(path.join(staged, '.gitkeep'), '');

    for (const event of events) {
      const images = eventImages(event.eventDate);
      if (!images.length) {
        skipped.push({ eventDate: event.eventDate, reason: 'no gallery images' });
        continue;
      }

      for (const source of images) {
        const image = await readExportImage(source);
        for (const { outboxName, width, height } of socialImageFormats) {
          const presetDir = path.join(staged, outboxName);
          fs.mkdirSync(presetDir, { recursive: true });
          const target = path.join(presetDir, outputName(event.eventDate, source));
          await writeFramedImage(image, target, { width, height, quality: 86 });
          results.push({
            eventDate: event.eventDate,
            preset: outboxName,
            source,
            filePath: path.join(outboxRoot, outboxName, path.basename(target)),
            width,
            height,
          });
        }
      }
    }

    return {
      events,
      images: results,
      skipped,
    };
  });
}

const isCli = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

if (isCli) {
  const onlyDate = process.argv[2] || '';

  if (onlyDate && !isEventDate(onlyDate)) {
    console.error('Usage: npm run event:outbox -- [YYYY-MM-DD]');
    process.exit(1);
  }

  try {
    const result = await createEventOutboxImages({ onlyDate });
    const eventCount = new Set(result.images.map((image) => image.eventDate)).size;
    console.log(`Created ${result.images.length} social image(s) for ${eventCount} event(s) in ${outboxRoot}`);
    for (const skipped of result.skipped) {
      console.log(`Skipped ${skipped.eventDate}: ${skipped.reason}`);
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
