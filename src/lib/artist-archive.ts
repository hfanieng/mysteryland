import { getCollection } from 'astro:content';
import { ticketPriceCents } from '../scripts/lib/ticket-prices.mjs';
import { isFutureEvent, upcomingEvents } from '../scripts/lib/upcoming-events.mjs';

const normalize = (name: string) => name.normalize('NFC').trim().toLocaleLowerCase('de-DE');
const dateFormat = new Intl.DateTimeFormat('de-DE', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC',
});

export const artistToursHeading = { slug: 'touren-und-termine', text: 'Touren und Termine' };

export async function getArtistArchive(artist: string, aliases: string[] = []) {
  const names = new Set([artist, ...aliases].map(normalize));
  const now = new Date();

  function hasArtist(credit: string | string[] | undefined) {
    const credits = typeof credit === 'string' ? [credit] : credit ?? [];
    return credits.some((name) => names.has(normalize(name)));
  }

  const entries = await getCollection('docs', ({ id, data }) =>
    id.startsWith('events/') && Boolean(data.pubDate) &&
    [data.artist, data.performingAs, data.support, data.guest].some(hasArtist)
  );

  const events = entries.map(({ id, data, body }) => {
    const date = data.pubDate!;
    const dateLabel = dateFormat.format(date);
    const location = [data.city, data.venue].filter(Boolean).join(' · ');
    const headliner = data.artist?.length === 1
      ? data.artist[0]
      : data.artist?.find((name) => normalize(name) === normalize(data.displayTitle ?? ''));
    const isHeadliner = hasArtist(headliner);

    return {
      id: id.replace(/\/index$/, ''),
      body,
      date,
      dateLabel,
      location: location || data.displayTitle || data.title,
      tour: data.tour && data.tour !== 'TBA' ? data.tour : undefined,
      ticketCents: isHeadliner ? ticketPriceCents(data, now) : undefined,
      seen: data.status === 'completed' && !isFutureEvent(date, now),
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
