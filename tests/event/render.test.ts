import assert from 'node:assert/strict';
import test from 'node:test';
import { renderEventMdx } from '../../src/scripts/event/render.ts';

const event = { title: 'Testkonzert', pubDate: '2026-07-25' };

test('omits link cards for original posts on fanieng.com', () => {
  for (const externalUrl of [
    'https://fanieng.com/2026/07/25/testkonzert/',
    'https://www.fanieng.com/2026/07/25/testkonzert/',
  ]) {
    assert.doesNotMatch(renderEventMdx({ ...event, externalUrl }), /LinkCard|Mehr Informationen/);
  }
});

test('keeps link cards for external sources', () => {
  const externalUrl = 'https://example.org/archive/testkonzert/';
  const mdx = renderEventMdx({ ...event, externalUrl });
  assert.match(mdx, /import \{ Card, LinkCard \}/);
  assert.ok(mdx.includes(`href="${externalUrl}"`));
});
