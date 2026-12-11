import { getCollection } from 'astro:content';
import topVenues from '@/data/top-venues.json';
import { artistNames, normalizeName, wasSeen } from './artist-archive';

const venueKey = (name: string) => normalizeName(name).replace(/[\s-]+/g, '');
const unspecifiedArtists = new Set(['', 'tba', 'verschiedene künstler:innen']);

export async function getTopVenues() {
  const events = await getCollection('docs', ({ id, data }) => id.startsWith('events/') && Boolean(data.venue) && !data.draft);
  return topVenues.map(({ name, city, country, aliases }) => {
    const names = new Set([name, ...(aliases ?? [])].map(venueKey));
    const entries = events.filter(({ data }) =>
      data.city === city && data.country === country && names.has(venueKey(data.venue ?? ''))
    );
    return { name, city, entries, total: entries.length };
  }).sort((a, b) => b.total - a.total).slice(0, 5);
}

export async function getVenueSlides(venues: Awaited<ReturnType<typeof getTopVenues>>) {
  const now = new Date();
  const artistProfiles = await getCollection('docs', ({ id }) => id.startsWith('artists/'));
  const artistAliases = new Map<string, string>();
  for (const { data } of artistProfiles) {
    if (!data.artistName) continue;
    const canonical = normalizeName(data.artistName);
    for (const alias of artistNames(data.artistName, data.aliases)) {
      artistAliases.set(alias, canonical);
    }
  }

  return venues.map(({ name, city, entries, total }) => {
    const artists = new Set<string>();
    for (const { data } of entries) {
      if (!wasSeen(data, now)) continue;
      const credits = [data.artist ?? [], data.support ?? [], data.guest ?? []].flat();
      for (const credit of credits) {
        const key = normalizeName(credit);
        if (!unspecifiedArtists.has(key)) artists.add(artistAliases.get(key) ?? key);
      }
    }

    return {
      title: `${city}/${name}`,
      icon: 'lucide:landmark',
      counts: [
        { icon: 'lucide:mic-vocal', label: 'Gesehene Artists', value: artists.size },
        { icon: 'lucide:tag', label: 'Events im Archiv', value: total },
      ],
    };
  });
}
