import test from 'node:test';
import assert from 'node:assert/strict';
import { ticketPriceCents } from '../../src/lib/ticket-prices.ts';
import { isFutureEvent } from '../../src/lib/event-date.ts';
import { upcomingEvents } from '../../src/lib/upcoming-events.ts';

test('upcoming events exclude past, today, cancelled and undated events and sort chronologically', () => {
  const event = (id: string, date?: string, status = 'scheduled') => ({ id, data: { pubDate: date ? new Date(date) : undefined, status } });
  const events = [event('later', '2027-04-14'), event('past', '2026-09-01'),
    event('today', '2026-09-28'), event('next', '2027-02-21'),
    event('cancelled', '2027-01-01', 'cancelled'), event('undated'),
    event('completed', '2027-01-01', 'completed'), event('postponed', '2027-01-01', 'postponed')];
  assert.deepEqual(upcomingEvents(events, new Date('2026-09-28T10:00:00Z')).map(e => e.id), ['next', 'later']);
  assert.equal(events[0].id, 'later');
});

test('future-event boundary uses the Berlin calendar date', () => {
  const midnightInBerlin = new Date('2026-09-28T22:30:00Z');
  assert.equal(isFutureEvent(new Date('2026-09-29'), midnightInBerlin), false);
  assert.equal(isFutureEvent(new Date('2026-09-30'), midnightInBerlin), true);
  assert.equal(isFutureEvent(undefined, midnightInBerlin), false);
  assert.equal(isFutureEvent('invalid', midnightInBerlin), false);
});

test('archive prices distinguish free admission, unknown prices and unconfirmed purchases', () => {
  const now = new Date('2026-01-01');
  const planned = { status: 'scheduled', pubDate: '2027-01-01', price: 66.40 };
  assert.equal(ticketPriceCents({ price: 0 }, now), 0);
  assert.equal(ticketPriceCents({}, now), undefined);
  assert.equal(ticketPriceCents(planned, now), undefined);
  assert.equal(ticketPriceCents({ ...planned, ticketPurchased: true }, now), 6640);
});
