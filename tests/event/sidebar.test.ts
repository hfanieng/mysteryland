import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { eventSidebar } from '../../scripts/lib/event-sidebar.ts';

test('sidebar discovers populated years, newest first, and opens the Berlin calendar year', context => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'event-sidebar-'));
  context.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const year of ['1979', '2027', '2031', 'notes', '2020']) {
    fs.mkdirSync(path.join(root, year));
    if (year !== '2020') fs.writeFileSync(path.join(root, year, 'event.mdx'), '');
  }
  const years = eventSidebar(root, new Date('2026-12-31T23:00:00Z'));
  assert.deepEqual(years.map(year => year.label), ['2031', '2027', '1979']);
  assert.deepEqual(years.filter(year => !year.collapsed).map(year => year.label), ['2027']);
  assert.deepEqual(years[0].items, [{ autogenerate: { directory: 'events/2031' } }]);
});
