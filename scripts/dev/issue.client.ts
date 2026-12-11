import { matchEventIssues, type EventIssue } from '../lib/match-event-issues.ts';
import '../social/selects.ts';
import type { PhotosItem } from './photos-intake.ts';
import type { IssueCatalog } from './issue-github.ts';
import type { readIssueImage } from '../event/media.ts';

const form = document.querySelector('form')!;
const drop = document.querySelector<HTMLElement>('#drop')!;
const picker = document.querySelector<HTMLInputElement>('#image')!;
const status = document.querySelector<HTMLElement>('#status')!;
const result = document.querySelector<HTMLElement>('#result')!;
const submit = form.querySelector('button.primary') as HTMLButtonElement;
const input = (id: string) => document.getElementById(id) as HTMLInputElement;
const select = (id: string) => document.getElementById(id) as HTMLSelectElement;
type ImageData = ReturnType<typeof readIssueImage> & {photos?: PhotosItem; notice?: string};
const archiveButton = document.querySelector<HTMLButtonElement>('#archive')!;
const normalized = (s: string) => s.trim().normalize('NFC').toLocaleLowerCase('de');
const preview = document.querySelector<HTMLImageElement>('#preview')!;
const sourceData = document.querySelector<HTMLTableCellElement>('#source-data')!;
const empty = document.querySelector<HTMLElement>('#empty')!;
preview.onload = () => { preview.hidden = false; };
preview.onerror = () => { preview.hidden = true; };
let revision = 0;
let saving = false;

let issues: EventIssue[] = [];
const fieldRows: Record<string,string> = {
  'Start date':'date', City:'city', Venue:'venue', Preis:'price', Veranstalter:'organizers',
};
const optionColors: Record<string,string> = {
  BLUE:'#388bfd', GREEN:'#3fb950', YELLOW:'#d29922', ORANGE:'#db6d28', RED:'#f85149',
  PINK:'#db61a2', PURPLE:'#a371f7', GRAY:'#8b949e',
};

function showStored(issue?: EventIssue) {
  const link = document.querySelector<HTMLAnchorElement>('#stored-issue')!;
  link.hidden = !issue;
  if (issue) {
    link.href = issue.url;
    link.textContent = '#' + issue.number;
  }
  const cells = form.querySelectorAll<HTMLElement>('[data-stored]');
  for (const cell of cells) cell.replaceChildren();
  const cellFor = (key: string) => form.querySelector<HTMLElement>('[data-stored="' + key + '"]')!;
  function badge(key: string, text: string, color?: string) {
    const span = document.createElement('span');
    span.className = 'gh-value';
    span.textContent = text;
    if (color) {
      const cssColor = /^[a-f\d]{6}$/i.test(color) ? '#' + color : optionColors[color];
      if (cssColor) span.style.setProperty('--badge-color', cssColor);
    }
    cellFor(key).append(span);
  }
  if (issue) {
    cellFor('title').textContent = issue.title;
    for (const label of issue.labels ?? []) {
      badge(issue.artists.includes(label.name) ? 'artists' : 'other', label.name, label.color);
    }
    for (const field of issue.fields ?? []) {
      const row = fieldRows[field.name] || 'other';
      for (const value of field.values) {
        badge(row, row === 'other' ? field.name + ': ' + value.name : value.name, value.color);
      }
    }
  }
  for (const cell of cells) if (!cell.hasChildNodes()) cell.textContent = '—';
}

function showExisting() {
  const identity = { title:input('title').value, date:input('date').value, city:select('city').value, venue:select('venue').value,
    artists:Array.from(select('artists').selectedOptions, option => option.value) };
  const matches = matchEventIssues(identity, issues);
  const confirmed = matches.filter(match => match.confirmed);
  showStored(confirmed.length === 1 ? confirmed[0].issue : undefined);
  const target = document.querySelector('#existing')!;
  target.replaceChildren();
  submit.hidden = matches.some(match => match.confirmed);
  if (!matches.length) target.textContent = 'Kein passendes Event-Issue gefunden.';
  for (const {issue, confirmed} of matches) {
    const link = document.createElement('a');
    link.href = issue.url;
    link.textContent = '#' + issue.number + ' · ' + issue.title + (issue.state === 'CLOSED' ? ' (geschlossen)' : '');
    target.append(confirmed ? 'Vorhandenes Event-Issue: ' : 'Möglicher Treffer: ', link, document.createElement('br'));
  }
}
form.addEventListener('input', showExisting);
form.addEventListener('change', showExisting);

async function json<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch('/__issue/' + path, init);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Anfrage fehlgeschlagen.');
  return data;
}

function populate(id: string, options: string[], suggestions: string[]) {
  const element = select(id);
  const matches = suggestions.map(normalized);
  element.replaceChildren();
  if (!element.multiple) element.add(new Option('Auswählen …', ''));
  for (const option of options) {
    element.add(new Option(option, option, false, matches.includes(normalized(option))));
  }
  element.dispatchEvent(new Event('change', { bubbles: true }));
}

async function load(files: File[]) {
  if (saving) return;
  const current = ++revision;
  form.hidden = true;
  empty.hidden = false;
  sourceData.hidden = true;
  if (preview.src) URL.revokeObjectURL(preview.src);
  preview.removeAttribute('src');
  preview.hidden = true;
  archiveButton.hidden = true;
  result.replaceChildren();
  if (files.length !== 1) {
    status.textContent = 'Bitte genau ein Bild ablegen oder über die Dateiauswahl öffnen.';
    return;
  }
  const [file] = files;
  preview.src = URL.createObjectURL(file);
  status.textContent = 'Bilddaten und GitHub-Auswahl werden geladen …';
  try {
    const [image, catalog] = await Promise.all([
      json<ImageData & {archive?:ImageData}>('image', {method:'POST', headers:{'X-Image-Name': encodeURIComponent(file.name)}, body:file}),
      json<Omit<IssueCatalog,'fields'>>('catalog'),
    ]);
    if (revision !== current) return;
    issues = catalog.issues ?? [];
    document.querySelector('#template-labels')!.textContent = (catalog.templateLabels ?? []).join(' · ');
    const apply = (image: ImageData, sourceName = image.photos?.filename || file.name) => {
      const tags = image.keywords;
      populate('artists', catalog.artists, [...tags, image.name || '']);
      populate('organizers', catalog.organizers, tags);
      populate('category', catalog.categories, [image.category || 'TBA']);
      const location = (explicit: string | undefined, options: string[]) => {
        const tagged = options.filter(option => tags.some(tag => normalized(tag) === normalized(option)));
        return tagged.length === 1 ? tagged : explicit ? [explicit] : [];
      };
      populate('city', catalog.cities, location(image.city, catalog.cities));
      populate('venue', catalog.venues, location(image.venue, catalog.venues));
      input('title').value = image.name || (select('artists').selectedOptions.length === 1 ? select('artists').value : '');
      input('source').value = file.name;
      input('date').value = image.date || image.imageDate || '';
      input('price').value = image.price?.toString() || '';
      input('country').value = image.country || '';
      const known = [image.name, image.country, image.category, image.city, image.venue, ...Array.from(select('artists').selectedOptions, o => o.value), ...Array.from(select('organizers').selectedOptions, o => o.value)].filter((v): v is string => !!v).map(normalized);
      const extra = tags.filter(tag => !known.includes(normalized(tag)) && !/^€\s*\d+(?:[.,]\d{1,2})?$/.test(tag));
      input('notes').value = [extra.length ? 'Schlagwörter: ' + extra.join(', ') : '',image.city && normalized(select('city').value) !== normalized(image.city) && 'Stadt laut Beschreibung: ' + image.city, image.venue && normalized(select('venue').value) !== normalized(image.venue) && 'Venue laut Beschreibung: ' + image.venue, image.priceIssue, image.yearIssue].filter(Boolean).join('\n');
      const tagged = (options: string[]) => tags.filter(tag => options.some(option => normalized(option) === normalized(tag)));
      const sourceValues: Record<string, (string | undefined)[]> = {
        title: [image.name], artists: [image.name, ...tagged(catalog.artists)],
        date: [image.date || image.imageDate], city: [image.city, ...tagged(catalog.cities)],
        venue: [image.venue, ...tagged(catalog.venues)],
        organizers: [...tagged(catalog.organizers), ...tags.filter(tag => /\b(?:GmbH|AG|KG|GbR)\b/i.test(tag))],
        price: tags.filter(tag => tag.startsWith('€')), category: [image.category],
        country: [image.country], source: [sourceName], notes: extra,
      };
      for (const cell of form.querySelectorAll<HTMLElement>('[data-source]')) {
        const values = new Map<string, string>();
        for (const value of sourceValues[cell.dataset.source!]) {
          if (value && !values.has(normalized(value))) values.set(normalized(value), value.trim());
        }
        cell.textContent = [...values.values()].join(' · ') || '—';
      }
      showExisting();
      const entries = [...image.metadata];
      if (image.photos) {
        entries.push(['Originaldatei in Fotos', image.photos.filename]);
        if (image.photos.date) entries.push(['Datum in Fotos (Ortszeit dieses Mac)', image.photos.date]);
        if (image.photos.location?.length === 2 && image.photos.location.every(Number.isFinite)) entries.push(['Koordinaten in Fotos', image.photos.location.join(', ')]);
      }
      document.querySelector('#metadata')!.replaceChildren(...entries.flatMap(([label,value]) => {
        const term = document.createElement('dt');
        term.textContent = label;
        const description = document.createElement('dd');
        description.textContent = value;
        return [term, description];
      }));
      status.textContent = file.name + ' · Angaben prüfen.' + (image.imageDate && !image.date ? ' Das Veranstaltungsdatum ist aus dem Bilddatum vorgeschlagen: ' + image.imageDate + '.' : '');
    };
    apply(image);
    if (image.photos) status.textContent += ' Angaben aus Apple Fotos übernommen.';
    if (image.notice) status.textContent += ' ' + image.notice;
    const archive = image.archive;
    if (archive) {
      archiveButton.hidden = false;
      archiveButton.textContent = 'Daten aus gleichnamigem Galeriebild übernehmen · ' + [archive.name, archive.city, archive.venue].filter(Boolean).join(' · ');
      archiveButton.onclick = () => {
        apply(archive);
        status.textContent = file.name + ' · Metadaten aus der lokalen Galerie übernommen.';
        archiveButton.hidden = true;
      };
    } else if (!image.name && !image.keywords.length) {
      status.textContent += ' Die übergebene Datei enthält keinen erkannten Eventnamen und keine Schlagwörter.';
    }
    submit.disabled = false;
    empty.hidden = true;
    sourceData.hidden = false;
    form.hidden = false;
  } catch (error) {
    if (current === revision) status.textContent = String(error);
  }
}

picker.onchange = () => { void load(Array.from(picker.files || [])); picker.value = ''; };
drop.ondragover = event => { event.preventDefault(); drop.classList.add('active'); };
drop.ondragleave = () => drop.classList.remove('active');
drop.ondrop = event => {
  event.preventDefault();
  drop.classList.remove('active');
  void load(Array.from(event.dataTransfer?.files || []));
};

form.onsubmit = async event => {
  event.preventDefault();
  if (submit.hidden || submit.disabled || saving || form.hidden) return;
  saving = true;
  submit.disabled = true;
  result.textContent = 'Issue wird erstellt …';
  const values = (id: string) => Array.from(select(id).selectedOptions, o => o.value);
  const data = Object.fromEntries(['title','source','date','price','country','notes','city','venue','category'].map(id => [id, input(id).value]));
  try {
    const {url} = await json<{url:string}>('create', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({...data,artists:values('artists'),organizers:values('organizers')})});
    const link = document.createElement('a');
    link.href = url;
    link.textContent = 'Erstelltes Event-Issue öffnen';
    result.replaceChildren(link);
  } catch (error) {
    result.textContent = String(error);
    submit.disabled = false;
  } finally { saving = false; }
};
