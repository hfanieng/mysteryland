import assert from 'node:assert/strict';
import test from 'node:test';
import { renderEventMdx } from '../../src/scripts/event/render.ts';
import { eventFacts } from '../../src/lib/event-facts.ts';

const event = { title: 'Testkonzert', pubDate: '2026-07-25' };

test('generated event pages keep factual values in frontmatter and link artists by name', () => {
  const mdx = renderEventMdx({
    ...event, venue: 'Testhalle', price: 39, ticketCategory: 'Innenraum',
    support: ['Erster Act', 'Zweiter Act'],
    supportLinks: [{ label: 'Zweiter Act', href: 'https://example.org/act' }],
  });
  const body = mdx.split('\n---\n')[1];
  assert.match(body, /<EventFacts artistLinks=\{\{"Zweiter Act":"https:\/\/example.org\/act"\}\} \/>/);
  assert.doesNotMatch(body, /Testhalle|Innenraum|39,00|facts=\{/);
});

test('event facts keep links attached across reordered names and preserve ticket price notes', () => {
  const facts = eventFacts({
    support: ['B', 'A'], ticketCategory: 'Innenraum', price: 0,
  }, { artistLinks: { A: 'https://example.org/a' }, priceNote: '(Abendkasse)' });
  assert.deepEqual(facts.find(fact => fact.label === 'Support')?.links, [
    { label: 'B', href: undefined }, { label: 'A', href: 'https://example.org/a' },
  ]);
  assert.match(facts.find(fact => fact.label === 'Preis')!.value!, /^0,00\s€ \(Abendkasse\)$/);
  assert.equal(facts.find(fact => fact.label === 'Kategorie')?.value, 'Innenraum');
});

test('distinguishes confirmed absence of support, unknown support and intentionally blank facts', () => {
  assert.equal(eventFacts({ support: [] })[0].value, 'keine Vorband');
  assert.deepEqual(eventFacts({ support: 'TBA', status: 'completed' }), []);
  assert.equal(eventFacts({ support: 'TBA', status: 'scheduled' })[0].value, 'TBA');
  assert.equal(eventFacts({ support: '' }, { showUnknownSupport: true })[0].value, '');
});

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
