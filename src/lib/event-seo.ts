import { organizersFromTags } from '../data/organizers.ts';

export function knownText(value: unknown) {
  const text = String(value ?? '').trim();
  return text === 'TBA' || text === '-' ? '' : text;
}

export function knownValues(value: unknown): string[] {
  // YAML arrays already delimit names, including names containing commas.
  const items = Array.isArray(value) ? value : String(value ?? '').split(',');
  return [...new Set(items.map(knownText).filter(Boolean))];
}

export function eventTitle(data: Record<string, unknown>) {
  return knownText(data.title) || knownValues(data.artist)[0] || '';
}

export function eventCategory(data: Record<string, unknown>) {
  const category = knownText(data.category);
  if (category) return category;
  const tags = knownValues(data.tags).map(tag => tag.toLocaleLowerCase('de-DE'));
  return ['Festival', 'Lesung', 'Konzert'].find(name => tags.includes(name.toLocaleLowerCase('de-DE'))) ?? '';
}

export function eventOrganizers(data: Record<string, unknown>) {
  const organizers = knownValues(data.organizer);
  return organizers.length ? organizers : organizersFromTags(knownValues(data.tags));
}
