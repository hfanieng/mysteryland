import type { CollectionEntry } from 'astro:content';

export interface Fact {
  icon: string;
  label: string;
  value?: string;
  links?: { label: string; href?: string }[];
}

export interface EventFactOptions {
  hide?: string[];
  tourLabel?: string;
  supportLabel?: string;
  displayDate?: string;
  priceNote?: string;
  showUnknownPrice?: boolean;
  showUnknownSupport?: boolean;
  lineup?: string[];
  artistLinks?: Record<string, string>;
}

const euro = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const longDate = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
});

export function formatTicketPrice(price?: number) {
  return price !== undefined && Number.isFinite(price) ? euro.format(price) : undefined;
}

export function formatFactDate(value?: string) {
  const match = value?.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  return match ? longDate.format(new Date(`${match[3]}-${match[2]}-${match[1]}T00:00:00Z`)) : value;
}

export function eventFacts(data: Partial<CollectionEntry<'docs'>['data']>, options: EventFactOptions = {}): Fact[] {
  const { hide = [], tourLabel = 'Tour', supportLabel = 'Support', artistLinks = {} } = options;
  const price = formatTicketPrice(data.price) ?? (options.showUnknownPrice ? 'TBA' : undefined);

  function artists(names?: string | string[]) {
    if (names === undefined) return {};
    const labels = Array.isArray(names) ? names : [names];
    const links = labels.map(label => ({
      label,
      href: Object.hasOwn(artistLinks, label) ? artistLinks[label] : undefined,
    }));
    return { value: labels.join(', '), links: links.some(link => link.href) ? links : undefined };
  }

  function support() {
    if (Array.isArray(data.support) && !data.support.length) return { value: 'keine Vorband' };
    const unknown = data.support === '' || data.support === 'TBA' || data.support === '-';
    if (unknown && data.status !== 'scheduled' && !options.showUnknownSupport) return {};
    return artists(data.support);
  }

  const facts: Fact[] = [
    { icon: 'lucide:globe', label: 'Land', value: data.country },
    { icon: 'lucide:map-pin', label: 'Stadt', value: data.city },
    { icon: 'lucide:landmark', label: 'Venue', value: data.venue },
    {
      icon: 'lucide:calendar-days', label: 'Datum',
      value: options.displayDate ?? (data.pubDate && longDate.format(data.pubDate)),
    },
    { icon: 'lucide:tag', label: 'Typ', value: data.category },
    { icon: 'lucide:venetian-mask', label: 'Auftritt als', value: data.performingAs },
    { icon: tourLabel === 'Programm' ? 'lucide:book-open' : 'lucide:route', label: tourLabel, value: data.tour },
    { icon: 'lucide:mic-vocal', label: supportLabel, ...support() },
    { icon: 'lucide:badge-euro', label: 'Preis', value: price && [price, options.priceNote].filter(Boolean).join(' ') },
    { icon: 'lucide:ticket-check', label: 'Kategorie', value: data.ticketCategory },
    { icon: 'lucide:mic-vocal', label: 'Gast', ...artists(data.guest) },
    { icon: 'lucide:mic-vocal', label: 'Line-up', ...artists(options.lineup) },
    { icon: 'lucide:clock', label: 'Beginn', value: data.startTime && data.startTime + ' Uhr' },
  ];
  return facts.filter(fact => fact.value !== undefined && !hide.includes(fact.label));
}
