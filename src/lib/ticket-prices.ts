import { isFutureEvent } from './event-date.ts';

const euro = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });

export function formatTicketPrice(price?: number) {
  return price !== undefined && Number.isFinite(price) ? euro.format(price) : undefined;
}

type PricedEvent = {
  price?: number;
  status?: string;
  pubDate?: Date | string;
  ticketPurchased?: boolean;
};

export function ticketPriceCents({ price, status, pubDate, ticketPurchased }: PricedEvent, now = new Date()) {
  if (price === undefined || price < 0) return undefined;
  if ((status === 'scheduled' || isFutureEvent(pubDate, now)) && !ticketPurchased) return undefined;

  const cents = Math.round(price * 100);
  return Number.isSafeInteger(cents) ? cents : undefined;
}
