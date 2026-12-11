import { github } from '../lib/github-api.ts';
import { eventIssues } from '../lib/event-issues.ts';
import { matchEventIssues } from '../lib/match-event-issues.ts';
import fs from 'node:fs';
import { parse } from 'yaml';
import { isEventDate } from '../../src/lib/event-date.ts';

const repo = 'repos/hfanieng/mysteryland';
const template = parse(fs.readFileSync(new URL('../../.github/ISSUE_TEMPLATE/02-neues-event.yml', import.meta.url), 'utf8'));
export const categories: string[] = template.body.find((item: {id: string}) => item.id === 'category').attributes.options;

type Field = {id: number; name: string; options?: {name: string}[]};
export async function issueOptions() {
  const [labels, fields] = await Promise.all([
    github(['--paginate', repo + '/labels?per_page=100', '--jq', '.[]|select(.color=="0052cc")|.name']),
    github(['user/issue-fields', '--jq', '[.[]|select(.name=="City" or .name=="Venue" or .name=="Start date" or .name=="Preis" or .name=="Veranstalter")]']),
  ]);
  const list: Field[] = JSON.parse(fields);
  const options = (name: string) => list.find(f => f.name === name)?.options?.map(o => o.name) ?? [];
  return { templateLabels: template.labels as string[], artists: labels.trim().split('\n').filter(Boolean), categories, cities: options('City'),
    venues: options('Venue'), organizers: options('Veranstalter'), fields: list };
}

export async function issueCatalog() {
  const [options, issues] = await Promise.all([issueOptions(), eventIssues()]);
  return { ...options, issues };
}

export type IssueCatalog = Awaited<ReturnType<typeof issueCatalog>>;
export interface EventInput {
  title: string; source: string; category: string; country: string; date: string; price: string;
  artists: string[]; city: string; venue: string; organizers: string[]; notes: string;
}

export function issuePayload(input: EventInput, catalog: IssueCatalog) {
  const fields: {field_id: number; value: string | number | string[]}[] = [];
  function add(name: string, value: string | number | string[]) {
    if (value === '' || (Array.isArray(value) && !value.length)) return;
    const field = catalog.fields.find(f => f.name === name);
    if (!field) throw new Error('GitHub-Feld fehlt: ' + name);
    if (field.options?.length && ![value].flat().every(v => field.options!.some(o => o.name === v))) throw new Error('Ungültige Auswahl: ' + name);
    fields.push({field_id: field.id, value});
  }
  if (!input.title.trim() || !input.source.trim() || !catalog.categories.includes(input.category)) throw new Error('Eventname, Quelle und Kategorie prüfen.');
  if (!input.artists.every(name => catalog.artists.includes(name))) throw new Error('Künstlerlabel unbekannt.');
  if (input.date && !isEventDate(input.date)) throw new Error('Ungültiges Veranstaltungsdatum.');
  if (input.price && !/^\d+(?:\.\d{1,2})?$/.test(input.price)) throw new Error('Ungültiger Preis.');
  add('Start date', input.date);
  add('City', input.city);
  add('Venue', input.venue);
  add('Veranstalter', input.organizers);
  if (input.price) add('Preis', Number(input.price));
  const sections = [['category', input.category], ['country', input.country], ['phase', 'Event vorbereiten'],
    ['sources', input.source], ['notes', input.notes]];
  const body = sections.filter(([,value]) => value.trim()).map(([id,value]) => {
    const heading = template.body.find((item: {id: string}) => item.id === id).attributes.label;
    return '### ' + heading + '\n\n' + value.trim();
  }).join('\n\n');
  return { title: input.title.trim(), type: template.type, labels: [...template.labels, ...input.artists], body, issue_field_values: fields };
}

export async function createEventIssue(input: EventInput) {
  const catalog = await issueCatalog();
  const payload = issuePayload(input, catalog);
  const existing = matchEventIssues(input, catalog.issues).filter(match => match.confirmed);
  if (existing.length) throw new Error('Event-Issue bereits vorhanden: ' + existing.map(match => '#' + match.issue.number).join(', '));
  return (await github(['--method', 'POST', repo + '/issues', '--input', '-', '--jq', '.html_url'], payload)).trim();
}
