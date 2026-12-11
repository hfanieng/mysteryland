import { getCollection } from 'astro:content';
import type { ImageMetadata } from 'astro';
import { archiveGallery } from './archive-gallery';

export const galleryImages = import.meta.glob<{ default: ImageMetadata }>('../content/gallery/**/*.{jpg,jpeg,png,webp}');

export async function ticketImages() {
  const tickets = await getCollection('gallery', ({ data }) => data.tags?.includes('Ticket') === true);
  return new Set(tickets.map(({ id, data }) =>
    `../content/gallery/${id.slice(0, id.lastIndexOf('/'))}/${data.filename}`));
}

type ArchiveEvent = { id: string; body?: string; dateLabel: string; location: string };

export async function artistImages(events: ArchiveEvent[], artist: string,
  galleryFallbacks: Partial<Record<string, ImageMetadata>>, fallbackToPhoto: boolean) {
  return (await Promise.all(events.map(async ({ id, body = '', dateLabel, location }) => {
    const caption = `${dateLabel} · ${location}`;
    const { ticket, photo } = archiveGallery(body, path => Boolean(galleryImages[path]));
    if (ticket) {
      const { default: src } = await galleryImages[ticket.path]();
      return { src, alt: `${ticket.label} · ${artist} · ${caption}`, caption, fit: 'contain' as const };
    }

    const poster = galleryFallbacks[id];
    if (poster) {
      return { src: poster, alt: `Tourplakat · ${artist} · ${caption}`, caption: `${caption} · Tourplakat`, fit: 'contain' as const };
    }

    if (fallbackToPhoto && photo) {
      const { default: src } = await galleryImages[photo.path]();
      return { src, alt: photo.alt || `Foto · ${artist} · ${caption}`, caption, fit: 'contain' as const };
    }
  }))).filter((image) => image !== undefined);
}
