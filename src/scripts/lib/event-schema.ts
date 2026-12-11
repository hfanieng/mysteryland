import { isoDate, isEventDate } from '../../lib/event-date.ts';

export { isoDate, isCurrentOrFutureEvent } from '../../lib/event-date.ts';

const GOOGLE_EVENT_STATUSES: Record<string, string> = {
  cancelled: 'https://schema.org/EventCancelled',
  postponed: 'https://schema.org/EventPostponed',
  scheduled: 'https://schema.org/EventScheduled',
};

export function googleEventStatus(value: unknown) {
  return GOOGLE_EVENT_STATUSES[String(value || '').toLowerCase()]
    ?? GOOGLE_EVENT_STATUSES.scheduled;
}

export function googleEventOffer({ price, eventStatus, startDate, url, name }: { price?: unknown; eventStatus: string; startDate?: unknown; url: string; name?: string }) {
  const validFrom = isoDate(startDate);

  if (
    typeof price !== 'number'
    || !Number.isFinite(price)
    || !isEventDate(validFrom)
  ) {
    return null;
  }

  return {
    '@type': 'Offer',
    price,
    priceCurrency: 'EUR',
    availability: eventStatus === GOOGLE_EVENT_STATUSES.scheduled
      ? 'https://schema.org/InStock'
      : 'https://schema.org/SoldOut',
    validFrom,
    url,
    ...(name ? { name } : {}),
  };
}
