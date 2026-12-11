import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { listMdxFiles, readFrontmatter } from '../../scripts/lib/frontmatter.ts';
import { eventOrganizers, eventTitle, knownValues } from '../../src/lib/event-seo.ts';
import { isoDate, isEventDate, isFutureEvent, isCurrentOrFutureEvent } from '../../src/lib/event-date.ts';

import { organizerUrl } from '../../src/data/organizers.ts';
import {
  googleEventOffer,
  googleEventStatus,
} from '../../src/lib/event-schema.ts';

test('past archive events are excluded from Google event rich results', () => {
  const today = new Date('2026-07-18T12:00:00Z');

  assert.equal(isCurrentOrFutureEvent('1992-09-21', today), false);
  assert.equal(isCurrentOrFutureEvent('2021-08-04', today), false);
  assert.equal(isCurrentOrFutureEvent('2026-07-17', today), false);
});

test('events today and in the future remain eligible', () => {
  const today = new Date('2026-07-18T12:00:00Z');

  assert.equal(isCurrentOrFutureEvent('2026-07-18', today), true);
  assert.equal(isCurrentOrFutureEvent('2027-04-12', today), true);
});

test('only Google-supported event status values are emitted', () => {
  assert.equal(googleEventStatus('cancelled'), 'https://schema.org/EventCancelled');
  assert.equal(googleEventStatus('postponed'), 'https://schema.org/EventPostponed');
  assert.equal(googleEventStatus('scheduled'), 'https://schema.org/EventScheduled');
  assert.equal(googleEventStatus('completed'), 'https://schema.org/EventScheduled');
});

test('event offers always contain a validFrom date', () => {
  const offer = googleEventOffer({
    price: 79.5,
    eventStatus: googleEventStatus('scheduled'),
    startDate: new Date('2027-04-12T18:30:00Z'),
    url: 'https://mysteryland.biz/events/2027/2027-04-12/',
    name: 'Innenraum',
  });

  assert.deepEqual(offer, {
    '@type': 'Offer',
    price: 79.5,
    priceCurrency: 'EUR',
    availability: 'https://schema.org/InStock',
    validFrom: '2027-04-12',
    url: 'https://mysteryland.biz/events/2027/2027-04-12/',
    name: 'Innenraum',
  });
});

test('offers without a finite price or validFrom date are omitted', () => {
  const baseOffer = {
    eventStatus: googleEventStatus('scheduled'),
    url: 'https://mysteryland.biz/events/2027/2027-04-12/',
  };

  assert.equal(googleEventOffer({ ...baseOffer, price: undefined, startDate: '2027-04-12' }), null);
  assert.equal(googleEventOffer({ ...baseOffer, price: 79.5, startDate: '' }), null);
});

test('every current or future event has all required Google event fields', async () => {
  const eventsRoot = new URL('../../src/content/docs/events/', import.meta.url);
  const eventsWithInvalidDates = [];
  const eventsWithoutSupportedStatus = [];
  const missingOrganizers = [];
  const organizersWithoutUrls = [];
  const missingImages = [];

  for (const eventFile of listMdxFiles(fileURLToPath(eventsRoot))) {
    const frontmatter = readFrontmatter(eventFile);
    assert.ok(frontmatter, `Missing frontmatter in ${eventFile}`);
    const { data } = frontmatter;
    if (!isCurrentOrFutureEvent(data.endDate ?? data.pubDate)) continue;

    const startDate = isoDate(data.pubDate);
    const endDate = isoDate(data.endDate ?? data.pubDate);
    if (
      !isEventDate(startDate)
      || !isEventDate(endDate)
      || endDate < startDate
    ) {
      eventsWithInvalidDates.push(`${eventFile}: ${startDate}–${endDate}`);
    }

    const status = String(data.status ?? '').trim().toLowerCase();
    if (!['scheduled', 'cancelled', 'postponed'].includes(status)) {
      eventsWithoutSupportedStatus.push(`${eventFile}: ${status || 'missing'}`);
    }

    const organizers = eventOrganizers(data);
    if (!organizers.length) missingOrganizers.push(eventFile);

    for (const organizer of organizers) {
      if (!organizerUrl(organizer)) {
        organizersWithoutUrls.push(`${eventFile}: ${organizer}`);
      }
    }

    const image = String(data.ogImage ?? '').trim();
    const imagePath = image.startsWith('/')
      ? new URL(`../../public${image}`, import.meta.url)
      : '';

    if (!imagePath || !await fileExists(imagePath)) {
      missingImages.push(`${eventFile}`);
    }
  }

  assert.deepEqual(eventsWithInvalidDates, []);
  assert.deepEqual(eventsWithoutSupportedStatus, []);
  assert.deepEqual(missingOrganizers, []);
  assert.deepEqual(organizersWithoutUrls, []);
  assert.deepEqual(missingImages, []);
});

async function fileExists(file: URL) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

test('Berlin midnight starts the event day for SEO and ends slider eligibility', () => {
  for (const [instant, day] of [['2026-07-17T22:00:00Z', '2026-07-18'], ['2026-12-10T23:00:00Z', '2026-12-11']]) {
    const now = new Date(instant);
    assert.equal(isFutureEvent(day, new Date(now.getTime() - 1)), true);
    assert.equal(isFutureEvent(day, now), false);
    assert.equal(isCurrentOrFutureEvent(day, now), true);
    assert.equal(isCurrentOrFutureEvent(instant, now), false);
  }
  assert.equal(isFutureEvent('2027-02-29', new Date('2026-01-01')), false);
});

test('SEO keeps complete titles without subtitles and preserves commas in artist names', () => {
  const title = 'Band in Hagen am 29. September 1979';
  assert.equal(eventTitle({ title, city: 'Hagen', pubDate: '1979-09-29' }), title);
  assert.deepEqual(knownValues(['Earth, Wind & Fire', 'TBA', '-']), ['Earth, Wind & Fire']);
});
