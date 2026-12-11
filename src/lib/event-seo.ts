import { organizerUrl, organizersFromTags } from '../data/organizers.ts';
import { googleEventOffer, googleEventStatus } from './event-schema.ts';
import { isoDate, isCurrentOrFutureEvent } from './event-date.ts';

export function knownText(value: unknown) {
  const text = String(value ?? '').trim();
  return text === 'TBA' || text === '-' ? '' : text;
}

export function knownValues(value: unknown): string[] {
  // YAML arrays already delimit names, including names containing commas.
  const items = Array.isArray(value) ? value : String(value ?? '').split(',');
  return [...new Set(items.map(knownText).filter(Boolean))];
}

export function eventTitle(data: Record<string, unknown>) {
  return knownText(data.title) || knownValues(data.artist)[0] || '';
}

export function eventCategory(data: Record<string, unknown>) {
  const category = knownText(data.category);
  if (category) return category;
  const tags = knownValues(data.tags).map(tag => tag.toLocaleLowerCase('de-DE'));
  return ['Festival', 'Lesung', 'Konzert'].find(name => tags.includes(name.toLocaleLowerCase('de-DE'))) ?? '';
}

export function eventOrganizers(data: Record<string, unknown>) {
  const organizers = knownValues(data.organizer);
  return organizers.length ? organizers : organizersFromTags(knownValues(data.tags));
}

export function eventMetadata(data: Record<string, unknown>, base: URL, pathname: string, lang?: string) {
  function absoluteUrl(value: unknown) {
    const url = String(value || '').trim();
    if (!url) return '';
    if (/^https?:\/\//i.test(url)) return url;

    return new URL(url.startsWith('/') ? url : `/${url}`, base).href;
  }

  const title = eventTitle(data);
  const description = knownText(data.description);
  const canonical = absoluteUrl(data.canonicalUrl || pathname);
  const image = absoluteUrl(data.ogImage || '/apple-touch-icon.png');
  const artists = knownValues(data.artist);
  const performingAs = knownText(data.performingAs);
  const performers = [...new Set([...artists, ...knownValues(data.support), ...knownValues(data.guest)])];
  const startDate = isoDate(data.pubDate);
  const endDate = isoDate(data.endDate || data.pubDate);
  const price = typeof data.price === 'number' && Number.isFinite(data.price) ? data.price : undefined;
  const category = eventCategory(data);
  const keywords = knownValues(data.tags);
  const venue = knownText(data.venue);
  const city = knownText(data.city);
  const country = knownText(data.country);
  const ticketCategory = knownText(data.ticketCategory);
  const organizers = eventOrganizers(data);
  const eventId = canonical ? `${canonical}#event` : '';
  const eventStatus = googleEventStatus(data.status);
  const offer = googleEventOffer({
    price,
    eventStatus,
    startDate,
    url: canonical,
    name: ticketCategory,
  });
  const isGoogleEvent = isCurrentOrFutureEvent(endDate);

  // Google event rich results are intended for events people can still attend.
  // Archive pages keep their regular metadata, but no longer advertise a past,
  // non-bookable event or the unsupported EventCompleted status to Google.
  const eventJsonLd = isGoogleEvent ? {
    '@context': 'https://schema.org',
    '@type': 'Event',
    ...(eventId ? { '@id': eventId } : {}),
    name: title,
    ...(performingAs ? { alternateName: performingAs } : {}),
    ...(description ? { description } : {}),
    startDate,
    endDate,
    eventStatus,
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    url: canonical,
    ...(lang ? { inLanguage: lang } : {}),
    image: [image],
    ...(category ? { additionalType: category } : {}),
    ...(keywords.length ? { keywords: keywords.join(', ') } : {}),
    location: {
      '@type': 'Place',
      ...(venue ? { name: venue } : {}),
      ...((city || country) ? { address: {
        '@type': 'PostalAddress',
        ...(city ? { addressLocality: city } : {}),
        ...(country ? { addressCountry: country } : {}),
      } } : {}),
    },
    ...(performers.length ? {
      performer: performers.map((name) => ({
        '@type': category === 'Lesung' ? 'Person' : 'MusicGroup',
        name,
      })),
    } : {}),
    ...(organizers.length ? {
      organizer: organizers.map((name) => {
        const url = organizerUrl(name);

        return {
          '@type': category === 'Lesung' ? 'Person' : 'Organization',
          name,
          ...(url ? { url } : {}),
        };
      }),
    } : {}),
    ...(offer ? { offers: offer } : {}),
  } : null;
  return { startDate, artists, category, image, eventJsonLd };
}
