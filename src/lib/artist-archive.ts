import { getCollection } from 'astro:content';
import { isFutureEvent, shortDate } from './event-date';
import { ticketPriceCents } from './ticket-prices.ts';
import { upcomingEvents } from './upcoming-events.ts';

export const normalizeName = (name: string) => name.normalize('NFC').trim().toLocaleLowerCase('de-DE');

export function artistNames(artist: string, aliases: string[] = []) {
  return new Set([artist, ...aliases].map(normalizeName));
}

export function wasSeen(data: { status?: string; pubDate?: Date }, now: Date) {
  return data.status === 'completed' && Boolean(data.pubDate) && !isFutureEvent(data.pubDate, now);
}

declare global {
  namespace App {
    interface Locals {
      artistArchive?: { names: Set<string>; archive: Awaited<ReturnType<typeof buildArtistArchive>> };
    }
  }
}

export const artistToursHeading = { slug: 'touren-und-termine', text: 'Touren und Termine' };

export async function getArtistArchive(artist: string, aliases: string[] = [], locals?: App.Locals) {
  const names = artistNames(artist, aliases);
  const cached = locals?.artistArchive;
  if (cached && names.size === cached.names.size && [...names].every(name => cached.names.has(name))) {
    return cached.archive;
  }
  const archive = await buildArtistArchive(names);
  if (locals) locals.artistArchive = { names, archive };
  return archive;
}

async function buildArtistArchive(names: Set<string>) {
  const now = new Date();

  function hasArtist(credit: string | string[] | undefined) {
    const credits = typeof credit === 'string' ? [credit] : credit ?? [];
    return credits.some((name) => names.has(normalizeName(name)));
  }

  const entries = await getCollection('docs', ({ id, data }) =>
    id.startsWith('events/') && Boolean(data.pubDate) &&
    [data.artist, data.performingAs, data.support, data.guest].some(hasArtist)
  );

  const events = entries.map(({ id, data, body }) => {
    const date = data.pubDate!;
    const dateLabel = shortDate(date);
    const location = [data.city, data.venue].filter(Boolean).join(' · ');
    const headliner = data.artist?.length === 1
      ? data.artist[0]
      : data.artist?.find((name) => normalizeName(name) === normalizeName(data.displayTitle ?? ''));
    const isHeadliner = hasArtist(headliner);

    return {
      id: id.replace(/\/index$/, ''),
      body,
      date,
      dateLabel,
      location: location || data.displayTitle || data.title,
      tour: data.tour && data.tour !== 'TBA' ? data.tour : undefined,
      ticketCents: isHeadliner ? ticketPriceCents(data, now) : undefined,
      seen: wasSeen(data, now),
      credit: [data.performingAs, hasArtist(data.guest) ? 'Gastauftritt' : hasArtist(data.support) ? 'Support' : undefined]
        .filter(Boolean).join(' · '),
    };
  }).sort((a, b) => b.date.getTime() - a.date.getTime() || a.id.localeCompare(b.id));

  const tours = new Map<string | undefined, typeof events>();
  let ticketTotalCents: number | undefined;
  for (const event of events) {
    const dates = tours.get(event.tour) ?? [];
    dates.push(event);
    tours.set(event.tour, dates);
    if (event.ticketCents !== undefined) ticketTotalCents = (ticketTotalCents ?? 0) + event.ticketCents;
  }

  const seenCount = events.filter(({ seen }) => seen).length;
  const upcomingCount = upcomingEvents(entries, now).length;

  const tourGroups = [...tours]
    .sort(([a], [b]) => Number(!a) - Number(!b))
    .map(([tour, dates]) => ({
      text: tour ?? 'Weitere Auftritte',
      slug: tour ? `tour-${dates.at(-1)!.id.split('/').slice(1).join('-')}` : 'weitere-auftritte',
      dates: [...dates].reverse(),
    }));

  return { events, tourGroups, ticketTotalCents, seenCount, upcomingCount };
}
