import { getCollection } from 'astro:content';
import { galleryImages, ticketImages } from './event-images';
import fallbackImage from '../assets/mysteryland.png';
import { eventCategory } from './event-seo';
import { isoDate, shortDate } from './event-date';
import { formatTicketPrice, ticketPriceCents } from './ticket-prices';
import { upcomingEvents } from './upcoming-events.ts';

export async function getArchiveOverview(now = new Date()) {
  const events = await getCollection('docs', ({ id, data }) => id.startsWith('events/') && !data.draft);
  const dates = events.flatMap(({ data }) => data.pubDate ? [data.pubDate] : []).sort((a, b) => a.getTime() - b.getTime());
  const prices = events.map(({ data }) => ticketPriceCents(data, now));
  const tagged = await ticketImages();
  const slides = await Promise.all(upcomingEvents(events, now).map(async ({ id, data }) => {
    const date = data.pubDate!;
    const directory = `../content/gallery/${isoDate(date).replaceAll('-', '/')}/`;
    const images = Object.keys(galleryImages).filter(name => name.startsWith(directory)).sort();
    const imagePath = images.find(name => tagged.has(name)) ?? images[0];
    const src = imagePath ? (await galleryImages[imagePath]()).default : fallbackImage;
    const title = data.displayTitle || data.artist?.join(', ') || data.title;
    const dateLabel = shortDate(date);
    const location = [data.city, data.venue].filter(Boolean);
    return {
      src, title,
      alt: imagePath ? `Eventbild ${title} am ${dateLabel}` : 'Mysteryland',
      caption: `${dateLabel} - ${location.join('@')}`,
      href: `/${id}/`,
      meta: [formatTicketPrice(data.price), data.ticketCategory ?? eventCategory(data)].filter(Boolean).join(' · '),
      description: [`${title} am ${dateLabel}`, ...location].join(' · '),
    };
  }));

  return {
    slides,
    last: slides.at(-1),
    firstDate: dates.length ? shortDate(dates[0]) : '',
    lastDate: dates.length ? shortDate(dates[dates.length - 1]) : '',
    count: events.length,
    cities: new Set(events.map(({ data }) => data.city).filter(Boolean)).size,
    free: prices.filter(price => price === 0).length,
    total: formatTicketPrice(prices.reduce<number>((sum, price) => sum + (price ?? 0), 0) / 100),
  };
}
