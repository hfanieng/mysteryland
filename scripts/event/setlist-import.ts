import { serializeFrontmatter } from '../lib/frontmatter.ts';
import { readEventDocument } from '../lib/write-event-revision.ts';
import { type Setlist, type createSetlistClient, directSetlistArtist, orderArtists, sameArtist, setlistDate, sortSetlistCards } from './setlist-api.ts';

type Client = ReturnType<typeof createSetlistClient>;

function setlistEvent(data: Record<string, unknown>) {
  const artists = Array.isArray(data.artist) ? data.artist.map(String) : [];

  return {
    artists: orderArtists(artists.length ? artists : [String(data.title || '')], Array.isArray(data.runningOrder) ? data.runningOrder : []),
    city: String(data.city || ''),
    venue: String(data.venue || ''),
  };
}

function normalize(value = '') {
  return String(value)
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^\p{Letter}\p{Number}]+/gu, '')
    .toLocaleLowerCase('de-DE');
}

function escapeHtml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function songsFromSetlist(setlist?: Setlist) {
  const sets = Array.isArray(setlist?.sets?.set) ? setlist.sets.set : [];
  return sets.flatMap((set) => Array.isArray(set.song) ? set.song : []);
}

function selectSetlist(setlists: Setlist[], artist: string, venue: string) {
  const matches = setlists.filter((setlist) =>
    sameArtist(setlist.artist?.name, artist)
    && songsFromSetlist(setlist).length
  );

  return matches.find((setlist) =>
    !venue || normalize(setlist.venue?.name) === normalize(venue)
  ) || matches[0];
}

async function findSetlists(fetchSetlists: Client, date: string, city: string, venue: string, artists: string[]) {
  const base = new URL('https://api.setlist.fm/rest/1.0/search/setlists');
  base.searchParams.set('date', setlistDate(date));
  if (city) base.searchParams.set('cityName', city);
  const found = new Map<string, Setlist>();
  try {
    let page = 1;
    let pageSize = 20;
    while (found.size < artists.length) {
      const url = new URL(base);
      if (page > 1) url.searchParams.set('p', String(page));
      const data = await fetchSetlists(url);
      const results = Array.isArray(data.setlist) ? data.setlist : [];
      for (const artist of artists) {
        if (found.has(artist)) continue;
        const match = selectSetlist(results, artist, venue);
        if (match) found.set(artist, match);
      }
      pageSize = Number(data.itemsPerPage) || pageSize;
      if (page * pageSize >= (Number(data.total) || results.length)) break;
      page++;
    }
    for (const artist of artists) {
      if (found.has(artist)) continue;
      const url = new URL(base);
      url.searchParams.set('artistName', artist);
      const data = await fetchSetlists(url, artist);
      const match = selectSetlist(Array.isArray(data.setlist) ? data.setlist : [], artist, venue);
      if (match) found.set(artist, match);
    }
    return { found, warning: '' };
  } catch (error) {
    // Preserve usable results when a later page or artist lookup fails.
    return { found, warning: error instanceof Error ? error.message : String(error) };
  }
}

function setlistCard(selected: Setlist | undefined, title: string) {
  const songs = songsFromSetlist(selected);
  if (!selected || !songs.length) return undefined;
  const songList = songs.map((song) => {
    const note = song.info ? ` (${escapeHtml(song.info)})` : '';
    return `        <li>${escapeHtml(song.name)}${note}</li>`;
  }).join('\n');

  return [
    `<Card title=${JSON.stringify(title)} icon="list-format">`,
    '    <ol>',
    songList,
    '    </ol>',
    '',
    `    <a href=${JSON.stringify(selected.url)} target="_blank" rel="noopener noreferrer">Setlist auf setlist.fm</a>`,
    '</Card>',
  ].join('\n');
}

const setlistSectionPattern = /(^## (?:Setlist|Setlists|Setlisten)[ \t]*\r?\n)([\s\S]*?)(?=\r?\n## |(?![\s\S]))/m;
const placeholderCard = /<Card title="Songs" icon="list-format">\s*(?:TBA|TODO)\s*<\/Card>/;

export async function addSetlists(root: string, date: string, fetchSetlists: Client, directId?: string) {
  const { file, frontmatter, save } = readEventDocument(root, date);
  const event = setlistEvent(frontmatter.data);
  const sectionMatch = frontmatter.body.match(setlistSectionPattern);
  if (!sectionMatch) throw new Error(`Setlist section not found in ${file}`);
  const existingTitles = [...sectionMatch[2].matchAll(/<Card title="([^"]+)" icon="list-format">/g)]
    .map((match) => match[1])
    .filter(Boolean);
  const pendingArtists = event.artists.filter((artist) => {
    const exists = event.artists.length === 1
      ? existingTitles.some((title) => normalize(title) === 'songs') && !placeholderCard.test(sectionMatch[2])
      : existingTitles.some((title) => sameArtist(title, artist));
    return !exists;
  });

  const unchanged = { file, added: 0, missing: [], warning: '' };
  if (!pendingArtists.length) return unchanged;

  let found: Map<string, Setlist>;
  let warning = '';
  if (directId) {
    const selected = await fetchSetlists(new URL(`https://api.setlist.fm/rest/1.0/setlist/${directId}`));
    const artist = directSetlistArtist(selected, date, event.artists);
    if (!pendingArtists.includes(artist)) return unchanged;
    found = new Map([[artist, selected]]);
  } else {
    ({ found, warning } = await findSetlists(fetchSetlists, date, event.city, event.venue, pendingArtists));
  }

  const additions: string[] = [];
  const missing: string[] = [];
  for (const artist of pendingArtists) {
    const selected = found.get(artist);
    const card = setlistCard(selected, event.artists.length > 1 ? selected?.artist?.name || artist : 'Songs');
    if (card) additions.push(card);
    else missing.push(artist);
  }
  if (!additions.length) {
    throw new Error(warning
      ? `${warning}\nKeine Setlists geschrieben; setlist.fm ist nach allen Wiederholungen weiterhin nicht verfügbar.`
      : `No setlists with songs found for: ${missing.join(', ')}`);
  }

  const existingContent = sectionMatch[2].replace(placeholderCard, '').trim();
  const sectionContent = sortSetlistCards(
    [existingContent, ...additions].filter(Boolean).join('\n\n'),
    event.artists,
  );
  const heading = event.artists.length > 1 ? '## Setlists\n' : sectionMatch[1];
  const replacement = `${heading}\n${sectionContent}\n`;
  const body = frontmatter.body.replace(setlistSectionPattern, () => replacement.replace(/\r?\n/g, frontmatter.newline));
  save(serializeFrontmatter({ ...frontmatter, body }));
  return { file, added: additions.length, missing, warning };
}
