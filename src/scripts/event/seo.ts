// src/scripts/event/seo.ts
// Audits and updates event SEO metadata: descriptions and OG images.
import fs from 'node:fs';
import { longDate } from '../../lib/event-date.ts';
import { eventCategory, eventTitle, knownText, knownValues } from '../../lib/event-seo.ts';
import { createEventOgImage, eventOgFilePath, eventOgPublicPath, firstEventImage } from './og.ts';
import { eventDateFromFile, listMdxFiles, parseFrontmatter, updateStringFields } from '../lib/frontmatter.ts';
import { readEventRevision } from '../lib/write-event-revision.ts';

const eventsRoot = './src/content/docs/events';

function venuePhrase(data: Record<string, unknown>) {
  const venue = knownText(data.venue);
  const city = knownText(data.city);

  if (venue && city) return ` in ${venue} in ${city}`;
  if (venue) return ` in ${venue}`;
  if (city) return ` in ${city}`;
  return '';
}

function joinGermanList(items: unknown) {
  const values = knownValues(items);
  if (values.length <= 1) return values[0] || '';
  if (values.length === 2) return `${values[0]} und ${values[1]}`;
  return `${values.slice(0, -1).join(', ')} und ${values.at(-1)}`;
}

function generatedDescription(data: Record<string, unknown>, eventDate: string) {
  const category = eventCategory(data) || 'Konzert';
  const title = eventTitle(data);
  const tour = knownText(data.tour);
  const date = longDate(eventDate);
  const location = venuePhrase(data);
  const support = joinGermanList(data.support);
  const guests = joinGermanList(data.guest);
  const artists = joinGermanList(data.artist);

  if (category === 'Festival') {
    return [
      `Eventbericht über ${title}`,
      location,
      date ? ` am ${date}` : '',
      artists ? ` mit ${artists}` : '',
      '.',
    ].join('');
  }

  if (category === 'Lesung') {
    return [
      `Eventbericht über die Lesung von ${title}`,
      tour ? ` auf der ${tour}` : '',
      location,
      date ? ` am ${date}` : '',
      guests ? ` mit ${guests}` : '',
      '.',
    ].join('');
  }

  if (category === 'Musical') {
    return [
      `Eventbericht über das Musical ${title}`,
      location,
      date ? ` am ${date}` : '',
      '.',
    ].join('');
  }

  return [
    `Eventbericht über das Konzert von ${title}`,
    tour ? ` auf der ${tour}` : '',
    location,
    date ? ` am ${date}` : '',
    support ? ` mit ${support}` : '',
    guests ? ` mit ${guests} als Gast` : '',
    '.',
  ].join('');
}

function isWeakDescription(value: unknown) {
  const description = String(value || '').trim();
  if (!description || ['TBA', 'TODO'].includes(description)) return true;
  if (/ am \d{4}-\d{2}-\d{2} in /.test(description)) return true;
  return /^[^.]+ am \d{4}-\d{2}-\d{2} in [^.]+\.$/.test(description);
}

async function updateEvent(filePath: string, { write }: { write: boolean }) {
  const revision = readEventRevision(filePath);
  const frontmatter = parseFrontmatter(revision.original, filePath);
  if (!frontmatter) return { filePath, skipped: 'missing frontmatter' };

  const { data } = frontmatter;
  const eventDate = eventDateFromFile(filePath, data.pubDate);
  if (!eventDate) return { filePath, skipped: 'missing event date' };

  const updates: Record<string, string> = {};
  const changes = [];
  const expectedOgImage = eventOgPublicPath(eventDate);
  const currentOgImage = knownText(data.ogImage);
  const sourceImage = firstEventImage(eventDate);
  const targetOgImage = eventOgFilePath(eventDate);

  if ((!currentOgImage || currentOgImage === '/apple-touch-icon.png') && sourceImage) {
    if (write && !fs.existsSync(targetOgImage)) {
      await createEventOgImage({ eventDate, sourceImage });
    }
    updates.ogImage = expectedOgImage;
    changes.push(fs.existsSync(targetOgImage) || write ? 'ogImage' : 'ogImage target missing');
  } else if (!currentOgImage) {
    updates.ogImage = '/apple-touch-icon.png';
    changes.push('ogImage fallback');
  }

  if (isWeakDescription(data.description)) {
    updates.description = generatedDescription(data, eventDate);
    changes.push('description');
  }

  if (write && changes.length) {
    revision.save(updateStringFields(frontmatter, updates));
  }

  return { filePath, changes, sourceImage };
}

const write = process.argv.includes('--write');
const results = [];

for (const filePath of listMdxFiles(eventsRoot)) {
  results.push(await updateEvent(filePath, { write }));
}

const changed = results.filter((result) => result.changes !== undefined).filter(result => result.changes.length);
const skipped = results.filter((result) => result.skipped);
const missingGallerySource = results.filter((result) => !result.sourceImage);

for (const result of changed) {
  console.log(`${write ? 'Updated' : 'Would update'} ${result.filePath}: ${result.changes.join(', ')}`);
}

for (const result of skipped) {
  console.log(`Skipped ${result.filePath}: ${result.skipped}`);
}

console.log(`${write ? 'SEO update' : 'SEO audit'} complete. Changed: ${changed.length}. Events without gallery source: ${missingGallerySource.length}.`);

if (!write) {
  console.log('Run npm run event:seo -- --write to apply changes.');
}
