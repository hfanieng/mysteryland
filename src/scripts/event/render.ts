// src/scripts/event/render.ts
// Central MDX renderer for event scaffold generation.
import { organizersFromTags } from '../../data/organizers.ts';

interface GalleryImage { variable: string; importPath: string; alt: string; title: string }
interface EventInput {
  title?: string;
  pubDate?: string;
  images?: GalleryImage[];
  artist?: string | string[];
  artists?: string[];
  tags?: string[];
  support?: string | string[];
  guest?: string | string[];
  organizer?: string | string[];
  asin?: string | string[];
  runningOrder?: { artist: string; start: string; end?: string }[];
  supportLinks?: { label: string; href?: string }[];
  videos?: (string | { id: string })[];
  scaffoldEmptySections?: boolean;
  price?: number;
  category?: string;
  eventType?: string;
  status?: string;
  ogImage?: string;
  fallbackOgImage?: string;
  sidebarLabel?: string;
  displayTitle?: string;
  tour?: string;
  city?: string;
  venue?: string;
  ticketCategory?: string;
  canonicalUrl?: string;
  performingAs?: string;
  description?: string;
  endDate?: string;
  country?: string;
  displayDate?: string;
  supportLabel?: string;
  intro?: string;
  externalUrl?: string;
}

export function yamlString(value: unknown) {
  return JSON.stringify(String(value || ''));
}

export function stringList(...values: unknown[]): string[] {
  return [...new Set(values
    .flat(2)
    .flatMap((value) => Array.isArray(value) ? value : String(value || '').split(','))
    .map((value) => String(value || '').normalize('NFC').trim())
    .filter(Boolean))];
}

export function priceValue(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value)
    ? `${value.toFixed(2).replace('.', ',')} €`
    : 'TBA';
}

function frontmatterArray(values: unknown) {
  return `[${stringList(values).map(yamlString).join(', ')}]`;
}

function frontmatterAsin(value: unknown) {
  const asins = stringList(value).map((item) => item.toUpperCase());
  if (!asins.length) return [];
  return [
    asins.length === 1
      ? `asin: ${yamlString(asins[0])}`
      : `asin: ${frontmatterArray(asins)}`,
  ];
}

function frontmatterScalarOrArray(key: string, value: unknown) {
  const values = stringList(value);
  if (!values.length) return [];
  return [
    values.length === 1
      ? `${key}: ${yamlString(values[0])}`
      : `${key}: ${frontmatterArray(values)}`,
  ];
}

function frontmatterRunningOrder(value: EventInput['runningOrder']) {
  if (!Array.isArray(value) || !value.length) return [];

  return [
    'runningOrder:',
    ...value.flatMap(({ artist, start, end }) => [
      `  - artist: ${yamlString(artist)}`,
      `    start: ${yamlString(start)}`,
      ...(end ? [`    end: ${yamlString(end)}`] : []),
    ]),
  ];
}

function factLinks(value: EventInput['supportLinks']) {
  const links = Array.isArray(value) ? value : [];
  if (!links.length) return '';

  const entries = links
    .filter(({ label }) => hasKnownValue(label))
    .map(({ label, href }) => {
      const value = `{ label: ${yamlString(label)}`;
      return String(href || '').trim()
        ? `${value}, href: ${yamlString(href)} }`
        : `${value} }`;
    })
    .join(', ');

  return entries ? `, links: [${entries}]` : '';
}

function hasKnownValue(value: unknown) {
  return knownValues(value).length > 0;
}

function knownValues(value: unknown) {
  return stringList(value).filter((item) => !['-', 'TBA', 'keine Vorband'].includes(item));
}

function isScheduledEvent(event: EventInput) {
  if (event.status === 'scheduled') return true;

  const value = String(event.pubDate || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const today = new Date().toISOString().slice(0, 10);
  return value > today;
}

function eventCategory(event: EventInput) {
  return event.category || event.eventType || 'Konzert';
}

function eventStatus(pubDate?: string) {
  const value = String(pubDate || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'TBA';

  const today = new Date().toISOString().slice(0, 10);
  return value > today ? 'scheduled' : 'completed';
}

function eventCanonicalUrl(pubDate?: string) {
  const value = String(pubDate || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';

  const year = value.slice(0, 4);
  return `/events/${year}/${value}/`;
}

function eventOgImage(event: EventInput) {
  return event.ogImage || event.fallbackOgImage || '/apple-touch-icon.png';
}

function dateLongLabel(value: unknown) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return '';

  return new Intl.DateTimeFormat('de-DE', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${match[1]}-${match[2]}-${match[3]}T00:00:00Z`));
}

function titleParts(input: EventInput) {
  const artists = stringList(input.artists || input.artist || input.title);
  const category = eventCategory(input);
  const sidebarLabel = input.sidebarLabel || '';
  const displayTitle = input.displayTitle
    || (category === 'Festival' ? sidebarLabel || input.tour || input.title : '')
    || artists[0]
    || input.title;
  const city = input.city || '';
  const venue = input.venue || '';
  const date = dateLongLabel(input.pubDate);
  const eventVerb = category === 'Konzert' ? 'live' : '';
  const title = input.title || [
    displayTitle,
    city ? `${eventVerb ? `${eventVerb} ` : ''}in ${city}` : eventVerb,
    venue,
    date ? `- ${date}` : '',
  ].filter(Boolean).join(' ');

  return { title, displayTitle };
}

function normalizeEvent(input: EventInput) {
  const titles = titleParts(input);

  return {
    ...input,
    ...titles,
    category: eventCategory(input),
    ticketCategory: input.ticketCategory || 'TBA',
    support: input.support || 'TBA',
    organizer: input.organizer || organizersFromTags(input.tags),
    status: input.status || eventStatus(input.pubDate),
    canonicalUrl: input.canonicalUrl || eventCanonicalUrl(input.pubDate),
    ogImage: eventOgImage(input),
  };
}

function imageImports(images: GalleryImage[]) {
  return images
    .map(({ variable, importPath }) => `import ${variable} from ${yamlString(importPath)};`)
    .join('\n');
}

function galleryBlock(images: GalleryImage[]) {
  if (!images.length) return 'TBA';

  const entries = images
    .map(({ variable, alt, title }) =>
      `        { src: ${variable}, alt: ${yamlString(alt)}, title: ${yamlString(title)} },`
    )
    .join('\n');

  return `<Gallery
    images={[
${entries}
    ]}
/>`;
}

function videoList(videos: EventInput['videos']) {
  return [...new Set((Array.isArray(videos) ? videos : [])
    .map((video) => typeof video === 'string' ? video : video?.id)
    .map((id) => String(id || '').trim())
    .filter(Boolean))];
}

function placeholderCard(title: string, icon: string) {
  return `<Card title=${yamlString(title)} icon=${yamlString(icon)}>
    TBA
</Card>`;
}

function videosBlock(videos: EventInput['videos'], scaffoldEmptySections = false) {
  const ids = videoList(videos);
  if (!ids.length) {
    return scaffoldEmptySections
      ? placeholderCard('Videos', 'youtube')
      : 'TBA';
  }

  const entries = ids
    .map((id) => `        { id: ${yamlString(id)} },`)
    .join('\n');

  return `<YouTubeVideos
    videos={[
${entries}
    ]}
/>`;
}

function frontmatter(event: EventInput) {
  const artists = stringList(event.artists || event.artist || event.title);
  const tags = stringList(event.tags);
  const category = eventCategory(event);
  const sidebarLabel = event.sidebarLabel || artists[0] || event.title;

  return [
    '---',
    `title: ${yamlString(event.title)}`,
    'sidebar:',
    `  label: ${yamlString(sidebarLabel)}`,
    `displayTitle: ${yamlString(event.displayTitle)}`,
    `description: ${yamlString(event.description)}`,
    `tour: ${yamlString(event.tour || 'TBA')}`,
    `artist: ${frontmatterArray(artists)}`,
    ...frontmatterRunningOrder(event.runningOrder),
    ...(hasKnownValue(event.performingAs)
      ? [`performingAs: ${yamlString(event.performingAs)}`]
      : []),
    `category: ${yamlString(category)}`,
    `ticketCategory: ${yamlString(event.ticketCategory)}`,
    ...frontmatterScalarOrArray('support', event.support),
    ...frontmatterScalarOrArray('guest', event.guest),
    ...frontmatterScalarOrArray('organizer', event.organizer),
    `status: ${yamlString(event.status)}`,
    `pubDate: ${event.pubDate}`,
    ...(event.endDate ? [`endDate: ${event.endDate}`] : []),
    `country: ${yamlString(event.country || 'TBA')}`,
    `city: ${yamlString(event.city || 'TBA')}`,
    `venue: ${yamlString(event.venue || 'TBA')}`,
    ...(typeof event.price === 'number' && Number.isFinite(event.price)
      ? [`price: ${event.price.toFixed(2)}`]
      : []),
    ...frontmatterAsin(event.asin),
    `ogImage: ${yamlString(event.ogImage)}`,
    `canonicalUrl: ${yamlString(event.canonicalUrl)}`,
    `tags: ${frontmatterArray(tags)}`,
    '---',
  ].join('\n');
}

function eventFacts(event: EventInput) {
  const displayDate = event.displayDate || dateLongLabel(event.pubDate) || 'TBA';
  const showSupport = hasKnownValue(event.support) || isScheduledEvent(event);
  const supportValue = hasKnownValue(event.support)
    ? knownValues(event.support).join(', ')
    : 'TBA';
  const organizerValue = hasKnownValue(event.organizer)
    ? knownValues(event.organizer).join(', ')
    : 'TBA';
  const facts = [
    `        { icon: 'lucide:globe', label: 'Land', value: ${yamlString(event.country || 'TBA')} },`,
    `        { icon: 'lucide:map-pin', label: 'Stadt', value: ${yamlString(event.city || 'TBA')} },`,
    `        { icon: 'lucide:landmark', label: 'Venue', value: ${yamlString(event.venue || 'TBA')} },`,
    `        { icon: 'lucide:calendar-days', label: 'Datum', value: ${yamlString(displayDate)} },`,
    `        { icon: 'lucide:tag', label: 'Typ', value: ${yamlString(eventCategory(event))} },`,
    ...(hasKnownValue(event.performingAs)
      ? [`        { icon: 'lucide:venetian-mask', label: 'Auftritt als', value: ${yamlString(event.performingAs)} },`]
      : []),
    `        { icon: 'lucide:route', label: 'Tour', value: ${yamlString(event.tour || 'TBA')} },`,
    ...(showSupport
      ? [`        { icon: 'lucide:mic-vocal', label: ${yamlString(event.supportLabel || 'Support')}, value: ${yamlString(supportValue)}${factLinks(event.supportLinks)} },`]
      : []),
    `        { icon: 'lucide:badge-euro', label: 'Preis', value: ${yamlString(priceValue(event.price))} },`,
    `        { icon: 'lucide:ticket-check', label: 'Kategorie', value: ${yamlString(event.ticketCategory)} },`,
    ...(hasKnownValue(event.organizer)
      ? [`        { icon: 'lucide:building-2', label: 'Veranstalter', value: ${yamlString(organizerValue)} },`]
      : []),
  ].join('\n');

  return `<EventFacts
    facts={[
${facts}
    ]}
/>`;
}

export function renderEventMdx(input: EventInput) {
  const event = normalizeEvent(input);
  const images = Array.isArray(input.images) ? input.images : [];
  const videos = videoList(input.videos);
  const scaffoldEmptySections = input.scaffoldEmptySections === true;
  const intro = String(event.intro || 'TBA').trim();
  const setlistHeading = stringList(event.artists || event.artist).length > 1
    ? 'Setlists'
    : 'Setlist';
  const externalUrl = event.externalUrl?.trim();
  const externalHost = externalUrl
    ? URL.parse(externalUrl, 'https://mysteryland.biz')?.hostname.replace(/\.$/, '')
    : undefined;
  const includeExternalLink = externalUrl && externalHost !== 'fanieng.com' && externalHost !== 'www.fanieng.com';
  const starlightComponents = [
    'Card',
    ...(includeExternalLink ? ['LinkCard'] : []),
  ].join(', ');
  const imports = [
    `import { ${starlightComponents} } from '@astrojs/starlight/components';`,
    "import { Image } from 'astro:assets';",
    "import EventFacts from '@components/EventFacts.astro';",
    "import Gallery from '@components/Gallery.astro';",
    videos.length ? "import YouTubeVideos from '@components/YouTubeVideos.astro';" : '',
    imageImports(images),
  ].filter(Boolean).join('\n');
  const externalLink = includeExternalLink
    ? `
<LinkCard
    title="Mehr Informationen"
    href=${yamlString(externalUrl)}
/>`
    : '';

  return `${frontmatter(event)}
${imports}

${eventFacts(event)}

${intro}

## Galerie

${galleryBlock(images)}

## Videos

${videosBlock(videos, scaffoldEmptySections)}

## ${setlistHeading}

<Card title="Songs" icon="list-format">
    TBA
</Card>

## Album

${scaffoldEmptySections ? placeholderCard('Album', 'seti:audio') : 'TBA'}
${externalLink}
`;
}
