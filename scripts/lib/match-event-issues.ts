export interface EventIssue {
  number: number; title: string; url: string; state: string;
  labels?: {name: string; color: string}[];
  fields?: {name: string; values: {name: string; color?: string}[]}[];
  date: string; city: string; venue: string; artists: string[];
}

interface Identity {
  date?: string; title?: string; name?: string; city?: string; venue?: string; artists?: string[];
}

function normalize(value = '') {
  return value.normalize('NFC').trim().toLocaleLowerCase('de');
}

export function matchEventIssues(event: Identity, issues: EventIssue[]) {
  const name = normalize(event.title || event.name).replace(/^\d{2}\.\d{2}\.\d{4}\s*[-–—]\s*/, '');
  const city = normalize(event.city);
  return issues.flatMap(issue => {
    if (event.date && issue.date && event.date !== issue.date) return [];
    const primary = normalize(issue.title.split(/[@|]/)[0]);
    const artists = issue.artists.map(normalize);
    const sameName = !!name && (primary === name || normalize(issue.title) === name || artists.includes(name));
    const sameDate = !!event.date && event.date === issue.date;
    const differentCity = !!city && !!issue.city && city !== normalize(issue.city);
    const differentVenue = !!event.venue && !!issue.venue && normalize(event.venue) !== normalize(issue.venue);
    const related = event.artists?.some(artist => artists.includes(normalize(artist)));
    if (!sameDate && !sameName && !related) return [];
    return [{ issue, confirmed: sameDate && sameName && !differentCity && !differentVenue }];
  });
}
