import { github } from '../lib/github-api.ts';
import { eventIssue } from '../lib/event-issues.ts';
import { fieldRows, fieldValues, sameValues, type IssueChange } from '../lib/event-issue-change.ts';
import { issueOptions } from './issue-github.ts';
import { isEventDate } from '../../src/lib/event-date.ts';

const deps = {github,eventIssue,issueOptions};
const active = new Set<number>();

export async function updateEventIssue(number: number, change: IssueChange, api = deps) {
  if (!Number.isSafeInteger(number) || number < 1) throw new Error('Ungültige Issue-Nummer.');
  if (active.has(number)) throw new Error('Für dieses Issue läuft bereits eine Änderung.');
  active.add(number);
  try {
    const [before, options] = await Promise.all([api.eventIssue(number), api.issueOptions()]);
    const path = 'repos/hfanieng/mysteryland/issues/' + number;
    if (change.kind === 'label') {
      if (typeof change.add !== 'boolean' || !(options.artists.includes(change.name) || (change.add && options.templateLabels.includes(change.name)))) {
        throw new Error('Dieses Label ist kein gültiger Vorschlag.');
      }
      const hasLabel = (issue: typeof before) => !!issue.labels?.some(label => label.name === change.name);
      if (hasLabel(before) === change.add) return {issue:before};
      if (change.add) await api.github(['--method','POST',path + '/labels','--input','-'], {labels:[change.name]});
      else await api.github(['--method','DELETE',path + '/labels/' + encodeURIComponent(change.name)]);
      const issue = await api.eventIssue(number);
      if (hasLabel(issue) !== change.add) return {issue, conflict:'GitHub hat die Labeländerung nicht bestätigt.'};
      return {issue};
    }
    if (change.kind !== 'field' || !Object.hasOwn(fieldRows, change.name)) throw new Error('Unbekanntes Issue-Feld.');
    const {name, expected, proposed} = change;
    if (![expected,proposed].every(list => Array.isArray(list) && list.every(v => typeof v === 'string' && v.length > 0) && new Set(list).size === list.length)) throw new Error('Ungültige Feldwerte.');
    const field = options.fields.find(f => f.name === name);
    if (!field || (name !== 'Veranstalter' && proposed.length > 1)) throw new Error('Ungültiges Issue-Feld.');
    if (['City','Venue','Veranstalter'].includes(name) && !proposed.every(v => field.options?.some(o => o.name === v))) throw new Error('Unbekannte Feldoption.');
    const [first] = proposed;
    if (first && name === 'Start date' && !isEventDate(first)) throw new Error('Ungültiges Veranstaltungsdatum.');
    if (first && name === 'Preis' && (!/^\d+(?:\.\d{1,2})?$/.test(first) || !Number.isFinite(Number(first)))) throw new Error('Ungültiger Preis.');
    const wanted = name === 'Preis' && first ? [String(Number(first))] : proposed;
    const current = fieldValues(before, name);
    if (sameValues(current,wanted)) return {issue:before};
    if (!sameValues(current,expected)) return {issue:before, conflict:'Der GitHub-Wert wurde zwischenzeitlich geändert. Bitte erneut vergleichen.'};
    const endpoint = path + '/issue-field-values';
    if (!first) await api.github(['--method','DELETE',endpoint + '/' + field.id]);
    else {
      const value = name === 'Veranstalter' ? proposed : name === 'Preis' ? Number(first) : first;
      await api.github(['--method','POST',endpoint,'--input','-'], {issue_field_values:[{field_id:field.id,value}]});
    }
    const issue = await api.eventIssue(number);
    if (!sameValues(fieldValues(issue,name),wanted)) return {issue, conflict:'GitHub hat den vorgeschlagenen Feldwert nicht bestätigt.'};
    return {issue};
  } finally { active.delete(number); }
}
