import { isFutureEvent } from './event-date.ts';

type CalendarEvent = { id: string; data: { status?: string; pubDate?: Date } };

export function upcomingEvents<T extends CalendarEvent>(events: T[], now = new Date()) {
  return events
    .filter(({ data }) => data.status === 'scheduled' && isFutureEvent(data.pubDate, now))
    .sort((a, b) => a.data.pubDate!.getTime() - b.data.pubDate!.getTime() || a.id.localeCompare(b.id));
}
