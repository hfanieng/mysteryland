import { isFutureEvent } from './upcoming-events.mjs';

/** @param {{ price?: number, status?: string, pubDate?: Date | string, ticketPurchased?: boolean }} event */
export function ticketPriceCents({ price, status, pubDate, ticketPurchased }, now = new Date()) {
  if (price === undefined || price < 0) return undefined;
  if ((status === 'scheduled' || isFutureEvent(pubDate, now)) && !ticketPurchased) return undefined;

  const cents = Math.round(price * 100);
  return Number.isSafeInteger(cents) ? cents : undefined;
}
