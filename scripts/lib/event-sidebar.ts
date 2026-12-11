import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { berlinDate } from '../../src/lib/event-date.ts';

export function eventSidebar(root: string, now = new Date()) {
  const currentYear = berlinDate(now).slice(0, 4);
  return readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && /^\d{4}$/.test(entry.name))
    .map(entry => entry.name)
    .filter(year => readdirSync(join(root, year)).some(file => /\.mdx?$/.test(file)))
    .sort((a, b) => b.localeCompare(a))
    .map(year => ({
      label: year,
      collapsed: year !== currentYear,
      items: [{ autogenerate: { directory: `events/${year}` } }],
    }));
}
