import type { EventIssue } from './match-event-issues.ts';

export const fieldRows: Record<string,string> = {
  'Start date':'date', City:'city', Venue:'venue', Preis:'price', Veranstalter:'organizers',
};
export type IssueChange =
  | { kind:'label'; name:string; add:boolean }
  | { kind:'field'; name:string; expected:string[]; proposed:string[] };

export function fieldValues(issue: EventIssue, name: string) {
  return issue.fields?.find(field => field.name === name)?.values.map(value => value.name) ?? [];
}

export function sameValues(left: string[], right: string[]) {
  return left.length === right.length && left.every(value => right.includes(value));
}
