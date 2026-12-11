import { isEventDate } from '../../src/lib/event-date.ts';
import { loadEnv } from '../lib/core.ts';
import { isAsin } from './album-cover.ts';
import { addAlbum } from './album-import.ts';

loadEnv();
const [, , date, input] = process.argv;
const asin = (input || '').toUpperCase();
try {
  if (!isEventDate(date) || !isAsin(asin)) throw new Error('Usage: npm run event:album -- YYYY-MM-DD ASIN');
  const { file, title } = await addAlbum(date, asin, {
    eventsRoot: process.env.EVENTS_ROOT || './src/content/docs/events',
    coversRoot: process.env.COVERS_ROOT || './src/content/gallery/cover',
    amazonHost: process.env.AMAZON_HOST || 'www.amazon.de',
    affiliateTag: process.env.AMAZON_AFFILIATE_TAG || 'mysteryland-21',
  });
  console.log(`Added ${title} (${asin}) to ${file}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
