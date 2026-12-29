// Event dates are calendar days stored at UTC midnight. The current day is local to Berlin.
const berlin = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' });
const short = new Intl.DateTimeFormat('de-DE', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC',
});
const long = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
});

export function berlinDate(now = new Date()) {
  return berlin.format(now);
}

export function isoDate(value: unknown) {
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.toISOString().slice(0, 10) : '';
  return String(value ?? '').slice(0, 10);
}

export function isEventDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && isoDate(new Date(value)) === value;
}

export function nextEventDay(date: string) {
  if (!isEventDate(date)) throw new Error('Ungültiges Eventdatum.');
  const day = new Date(date);
  day.setUTCDate(day.getUTCDate() + 1);
  return isoDate(day);
}

export function shortDate(date: Date) {
  return short.format(date);
}

export function longDate(value?: Date | string) {
  const day = isoDate(value);
  return isEventDate(day) ? long.format(new Date(day)) : '';
}

export function isCurrentOrFutureEvent(endDate: unknown, today: Date | string = new Date()) {
  const day = isoDate(endDate);
  const current = today instanceof Date ? berlinDate(today) : isoDate(today);
  return isEventDate(day) && day >= current;
}

export function isFutureEvent(date: unknown, now = new Date()) {
  const day = isoDate(date);
  return isEventDate(day) && day > berlinDate(now);
}
