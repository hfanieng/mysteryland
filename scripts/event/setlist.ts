import { ensureDateArg, loadEnv } from '../lib/core.ts';
import { createSetlistClient, setlistIdFromUrl } from './setlist-api.ts';
import { addSetlists } from './setlist-import.ts';

loadEnv();
const [, , date, ...options] = process.argv;
const usage = 'Usage: npm run event:setlist -- YYYY-MM-DD [--url https://www.setlist.fm/setlist/...]';
ensureDateArg(date, usage);

try {
  if (options.length && (options.length !== 2 || options[0] !== '--url')) throw new Error(usage);
  const directId = options.length ? setlistIdFromUrl(options[1]) : undefined;
  const apiKey = process.env.SETLIST_API_KEY;
  if (!apiKey) throw new Error('Missing SETLIST_API_KEY in .env');
  const delay = Number(process.env.SETLIST_REQUEST_DELAY_MS ?? NaN);
  const retries = Number(process.env.SETLIST_MAX_RETRIES ?? NaN);
  const client = createSetlistClient({
    apiKey,
    userAgent: process.env.SETLIST_USER_AGENT || 'heiko@fanieng.com',
    requestDelayMs: Number.isFinite(delay) ? Math.max(0, delay) : undefined,
    maxRetries: Number.isInteger(retries) ? Math.max(0, retries) : undefined,
  });
  const result = await addSetlists(process.env.EVENTS_ROOT || './src/content/docs/events', date, client, directId);
  if (result.warning) console.warn(result.warning);
  console.log(result.added
    ? `Added ${result.added} setlist(s) to ${result.file}`
    : `Setlist already present in ${result.file}`);
  if (result.missing.length) console.warn(`No setlists with songs found for: ${result.missing.join(', ')}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
