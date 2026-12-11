import { fieldRows, fieldValues, sameValues, type IssueChange } from '../lib/event-issue-change.ts';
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
const empty = document.querySelector<HTMLElement>('#empty')!;
preview.onload = () => { preview.hidden = false; };
preview.onerror = () => { preview.hidden = true; };
let revision = 0;
let saving = false;

let issues: EventIssue[] = [];
let comparisonNumber: number | undefined;
let templateLabels: string[] = [];
const optionColors: Record<string,string> = {
  BLUE:'#388bfd', GREEN:'#3fb950', YELLOW:'#d29922', ORANGE:'#db6d28', RED:'#f85149',
  PINK:'#db61a2', PURPLE:'#a371f7', GRAY:'#8b949e',
};

function templateContent(id: string) {
  return document.querySelector<HTMLTemplateElement>('#' + id)!.content.cloneNode(true) as DocumentFragment;
}

const selectChanges = document.querySelector<HTMLInputElement>('#select-changes')!;
const saveChanges = document.querySelector<HTMLButtonElement>('#save-changes')!;
const selectedChanges = new Set<string>();
interface ProposedChange {
  number: number;
  change: IssueChange;
}
const changeOptions = new Map<HTMLInputElement, ProposedChange>();
const reviewResults = new Map<string, { number: number; row: string; change: IssueChange; error?: string }>();

function reviewKey({number, change}: ProposedChange) {
  return JSON.stringify([number, change.kind, change.name]);
}

function addReview(row: string, change: IssueChange, status: 'confirmed' | 'open' | 'error', error?: string) {
  const badge = templateContent('review-' + status);
  const label = badge.querySelector('span')!;
  if (change.kind === 'label') label.append(' · ' + change.name);
  if (error) {
    label.title = error;
    label.setAttribute('aria-label', label.textContent + '. ' + error);
  }
  form.querySelector('[data-review="' + row + '"]')!.append(badge);
}

function actionCell(key: string) {
  return form.querySelector<HTMLElement>('[data-actions="' + key + '"] .field-actions')!;
}

function refreshSelection() {
  const count = [...changeOptions.keys()].filter(option => option.checked).length;
  selectChanges.disabled = saving || changeOptions.size === 0;
  selectChanges.checked = count > 0 && count === changeOptions.size;
  selectChanges.indeterminate = count > 0 && count < changeOptions.size;
  saveChanges.disabled = saving || count === 0;
}

function offerFieldValue(key: string, values: string[]) {
  const control = form.querySelector<HTMLInputElement | HTMLSelectElement>('#' + key);
  if (!control) return;
  if (control instanceof HTMLSelectElement) {
    const options = Array.from(control.options, option => option.value);
    if (!values.every(value => options.includes(value))) return;
    const selected = Array.from(control.selectedOptions, option => option.value).filter(Boolean);
    if (selected.length === values.length && selected.every(value => values.includes(value))) return;
  } else {
    if (control.value === values[0] || (control.type === 'number' && control.value !== '' && control.valueAsNumber === Number(values[0]))) return;
  }
  const action = templateContent('apply-field');
  action.querySelector('button')!.addEventListener('click', () => {
    if (control instanceof HTMLSelectElement && control.multiple) {
      for (const option of control.options) option.selected = values.includes(option.value);
    } else {
      control.value = values[0] ?? '';
    }
    control.dispatchEvent(new Event(control instanceof HTMLSelectElement ? 'change' : 'input', { bubbles:true }));
  });
  actionCell(key).append(action);
}

function offerWrite(key: string, issue: EventIssue, change: IssueChange, caption: string) {
  const fragment = templateContent('select-change');
  const checkbox = fragment.querySelector('input')!;
  const identity = JSON.stringify([issue.number,change]);
  checkbox.setAttribute('aria-label',caption);
  checkbox.title = caption;
  checkbox.value = identity;
  checkbox.checked = selectedChanges.has(identity);
  checkbox.addEventListener('change', () => {
    if (checkbox.checked) selectedChanges.add(identity);
    else selectedChanges.delete(identity);
    refreshSelection();
  });
  changeOptions.set(checkbox,{number:issue.number,change});
  actionCell(key).append(fragment);
}

selectChanges.addEventListener('change', () => {
  const checked = selectChanges.checked;
  for (const checkbox of changeOptions.keys()) {
    checkbox.checked = checked;
    checkbox.dispatchEvent(new Event('change'));
  }
});

saveChanges.addEventListener('click', async () => {
  if (saving) return;
  const changes = [...changeOptions].filter(([checkbox]) => checkbox.checked);
  if (!changes.length) return;
  saving = true;
  form.inert = true;
  let completed = 0;
  let attempted: { request: ProposedChange; row: string } | undefined;
  try {
    for (const [checkbox, request] of changes) {
      const row = checkbox.closest<HTMLElement>('[data-actions]')!.dataset.actions!;
      attempted = {request,row};
      result.textContent = 'Änderungen für #' + request.number + ' werden geprüft …';
      const response = await fetch('/__issue/update', {method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify(request)});
      const data = await response.json();
      if (data.issue?.number === request.number) {
        issues = issues.map(item => item.number === request.number ? data.issue : item);
        comparisonNumber = request.number;
      }
      if (!response.ok || data.issue?.number !== request.number) {
        throw new Error(data.conflict || data.error || 'GitHub hat die Änderung nicht bestätigt.');
      }
      reviewResults.set(reviewKey(request), {...request,row});
      selectedChanges.delete(checkbox.value);
      completed++;
    }
    result.textContent = completed + ' Änderungen auf GitHub geprüft.';
  } catch (error) {
    if (attempted) {
      const {request,row} = attempted;
      reviewResults.set(reviewKey(request), {...request,row,error: error instanceof Error ? error.message : String(error)});
    }
    result.textContent = completed + ' von ' + changes.length + ' Änderungen auf GitHub geprüft. ' + String(error);
  } finally {
    saving = false;
    form.inert = false;
    showExisting();
  }
});

function offerIssueChanges(issue: EventIssue) {
  for (const [name,key] of Object.entries(fieldRows)) {
    const control = input(key);
    const proposed = control instanceof HTMLSelectElement
      ? Array.from(control.selectedOptions, option => option.value).filter(Boolean)
      : control.value ? [key === 'price' ? String(control.valueAsNumber) : control.value] : [];
    const expected = fieldValues(issue,name);
    if (!control.validity.valid || sameValues(expected, proposed)) continue;
    const caption = proposed.length ? 'Vorschlag in #' + issue.number + ' speichern' : name + ' in #' + issue.number + ' leeren';
    offerWrite(key, issue, {kind:'field',name,expected,proposed}, caption);
  }
  const artists = Array.from(select('artists').selectedOptions, option => option.value);
  const stored = issue.labels?.map(label => label.name) ?? [];
  for (const name of new Set([...artists,...issue.artists,...templateLabels])) {
    const add = artists.includes(name) || templateLabels.includes(name);
    if (add === stored.includes(name)) continue;
    offerWrite(templateLabels.includes(name) ? 'other' : 'artists', issue, {kind:'label',name,add},
      name + (add ? ' zu #' : ' aus #') + issue.number + (add ? ' hinzufügen' : ' entfernen'));
  }
}

function showStored(issue?: EventIssue) {
  saveChanges.closest('tfoot')!.hidden = !issue;
  changeOptions.clear();
  for (const row of form.querySelectorAll<HTMLElement>('[data-actions] .field-actions')) {
    row.replaceChildren();
    const key = row.parentElement!.dataset.actions!;
    const control = form.querySelector<HTMLElement>('#' + key);
    if (!control) continue;
    const action = templateContent('edit-field');
    const button = action.querySelector('button')!;
    const label = 'Vorschlag bearbeiten: ' + form.querySelector('label[for="' + key + '"]')!.textContent;
    button.title = label;
    button.setAttribute('aria-label',label);
    button.addEventListener('click', () => {
      const trigger = control.parentElement?.querySelector<HTMLButtonElement>('.searchable-select__trigger');
      if (trigger) trigger.click();
      else control.focus();
    });
    row.append(action);
  }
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
    offerFieldValue('title', [issue.title]);
    if (issue.labels) offerFieldValue('artists', issue.artists);
    for (const field of issue.fields ?? []) {
      const row = fieldRows[field.name] || 'other';
      for (const value of field.values) {
        badge(row, row === 'other' ? field.name + ': ' + value.name : value.name, value.color);
      }
      if (row !== 'other') offerFieldValue(row, field.values.map(value => value.name));
    }
  }
  for (const cell of cells) if (!cell.hasChildNodes()) cell.textContent = '—';
  const reviewCells = form.querySelectorAll<HTMLElement>('[data-review]');
  for (const cell of reviewCells) cell.replaceChildren();
  if (issue) {
    offerIssueChanges(issue);
    const open = new Set<string>();
    for (const [checkbox, request] of changeOptions) {
      const key = reviewKey(request);
      const previous = reviewResults.get(key);
      const {change} = request;
      const error = change.kind === 'field' && previous?.change.kind === 'field'
        ? sameValues(change.proposed, previous.change.proposed) && previous.error
        : change.kind === 'label' && previous?.change.kind === 'label' && change.add === previous.change.add && previous.error;
      const row = checkbox.closest<HTMLElement>('[data-actions]')!.dataset.actions!;
      addReview(row, change, error ? 'error' : 'open', error || undefined);
      open.add(key);
    }
    for (const [key, checked] of reviewResults) {
      if (checked.number !== issue.number || checked.error || open.has(key)) continue;
      const {change} = checked;
      const confirmed = change.kind === 'field'
        ? sameValues(fieldValues(issue, change.name), change.proposed)
        : !!issue.labels?.some(label => label.name === change.name) === change.add;
      if (confirmed) addReview(checked.row, change, 'confirmed');
    }
  }
  for (const cell of reviewCells) if (!cell.hasChildNodes()) cell.textContent = '—';
  const available = new Set([...changeOptions.keys()].map(option => option.value));
  for (const identity of selectedChanges) if (!available.has(identity)) selectedChanges.delete(identity);
  refreshSelection();
}

function showExisting() {
  const identity = { title:input('title').value, date:input('date').value, city:select('city').value, venue:select('venue').value,
    artists:Array.from(select('artists').selectedOptions, option => option.value) };
  const matches = matchEventIssues(identity, issues);
  const confirmed = matches.filter(match => match.confirmed);
  const manual = issues.find(issue => issue.number === comparisonNumber);
  if (manual && !matches.some(match => match.issue.number === manual.number)) matches.unshift({issue:manual,confirmed:false});
  document.querySelector<HTMLElement>('#release-issue')!.hidden = !manual;
  const compared = manual ?? (confirmed.length === 1 ? confirmed[0].issue : undefined);
  showStored(compared);
  submit.hidden = !!manual || confirmed.length > 0;
  document.querySelector<HTMLElement>('#existing')!.hidden = matches.length === 0;
  document.querySelector('#existing-status')!.textContent = matches.length ? '' : 'Kein passendes Event-Issue gefunden.';
  const rows = document.querySelector<HTMLTableSectionElement>('#issue-rows')!;
  rows.replaceChildren();
  for (const {issue, confirmed} of matches) {
    const row = rows.insertRow();
    const actions = templateContent('issue-actions');
    const link = actions.querySelector('a')!;
    link.href = issue.url;
    link.title = 'Issue #' + issue.number + ' öffnen';
    const button = actions.querySelector('button')!;
    button.setAttribute('aria-pressed', String(compared?.number === issue.number));
    button.addEventListener('click', () => {
      comparisonNumber = issue.number;
      showExisting();
      rows.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
    });
    const actionCell = row.insertCell();
    actionCell.className = 'data-table__actions';
    actionCell.append(actions);
    row.insertCell().textContent = '#' + issue.number + ' · ' + issue.title + (issue.state === 'CLOSED' ? ' (geschlossen)' : '');
    row.insertCell().textContent = confirmed ? 'Vorhandenes Event-Issue' : 'Möglicher Treffer';
  }
}
document.querySelector('#release-issue')!.addEventListener('click', () => {
  comparisonNumber = undefined;
  showExisting();
});
form.addEventListener('input', event => {
  if (event.target instanceof HTMLTextAreaElement || (event.target instanceof HTMLInputElement && event.target.type !== 'checkbox')) showExisting();
});
form.addEventListener('change', event => {
  if (event.target instanceof HTMLSelectElement) showExisting();
});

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
    templateLabels = catalog.templateLabels ?? [];
    document.querySelector('#template-labels')!.textContent = templateLabels.join(' · ');
    const apply = (image: ImageData, sourceName = image.photos?.filename || file.name) => {
      comparisonNumber = undefined;
      selectedChanges.clear();
      reviewResults.clear();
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
      const eventDate = image.imageDate || image.date;
      input('date').value = eventDate || '';
      input('price').value = image.price?.toString() || '';
      input('country').value = image.country || '';
      const known = [image.name, image.country, image.category, image.city, image.venue, ...Array.from(select('artists').selectedOptions, o => o.value), ...Array.from(select('organizers').selectedOptions, o => o.value)].filter((v): v is string => !!v).map(normalized);
      const extra = tags.filter(tag => !known.includes(normalized(tag)) && !/^€\s*\d+(?:[.,]\d{1,2})?$/.test(tag));
      input('notes').value = [extra.length ? 'Schlagwörter: ' + extra.join(', ') : '',image.city && normalized(select('city').value) !== normalized(image.city) && 'Stadt laut Beschreibung: ' + image.city, image.venue && normalized(select('venue').value) !== normalized(image.venue) && 'Venue laut Beschreibung: ' + image.venue, image.priceIssue, image.yearIssue].filter(Boolean).join('\n');
      const tagged = (options: string[]) => tags.filter(tag => options.some(option => normalized(option) === normalized(tag)));
      const sourceValues: Record<string, (string | undefined)[]> = {
        title: [image.name], artists: [image.name, ...tagged(catalog.artists)],
        date: [eventDate], city: [image.city, ...tagged(catalog.cities)],
        venue: [image.venue, ...tagged(catalog.venues)],
        organizers: [...tagged(catalog.organizers), ...tags.filter(tag => /\b(?:GmbH|AG|KG|GbR)\b/i.test(tag))],
        price: [image.price?.toLocaleString('de-DE', {style:'currency', currency:'EUR'})], category: [image.category],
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
      const entries = image.metadata.filter(([label]) => !['Aufnahmedatum', 'Erstellungsdatum', 'Stichwörter'].includes(label));
      if (image.capturedAt) entries.push(['Aufnahmedatum', image.capturedAt]);
      if (image.photos) {
        entries.push(['Originaldatei in Fotos', image.photos.filename]);
        if (image.photos.location?.length === 2 && image.photos.location.every(Number.isFinite)) entries.push(['Koordinaten in Fotos', image.photos.location.join(', ')]);
      }
      const sourceRows: Record<string,string> = {
        Titel:'title', Beschreibung:'title', Aufnahmedatum:'date',
        Stadt:'city', Ort:'venue', Land:'country',
        'Originaldatei in Fotos':'source',
      };
      const shownTags = new Set<string>();
      const heading = image.name ? normalized(image.name) : '';
      for (const cell of form.querySelectorAll<HTMLElement>('[data-evidence]')) {
        const key = cell.dataset.evidence!;
        const evidence = entries.filter(([label]) => (sourceRows[label] ?? 'other') === key);
        const rowValues = key === 'price' ? tags.filter(tag => tag.startsWith('€')) : sourceValues[key] ?? [];
        const keywords = tags.filter(tag => {
          const value = normalized(tag);
          if (shownTags.has(value) || !rowValues.some(item => item && normalized(item) === value)) return false;
          shownTags.add(value);
          return value !== heading && !evidence.some(([,raw]) => normalized(raw) === value);
        });
        if (key === 'source' && !evidence.length) evidence.push(['Dateiname', sourceName]);
        const description = image.metadata.find(([label]) => label === 'Beschreibung')?.[1];
        const fromDescription = ['city','venue'].includes(key) && description
          ? rowValues.find(value => value && normalized(description).includes(normalized(value)))
          : undefined;
        if (fromDescription && !evidence.some(([,value]) => normalized(value) === normalized(fromDescription))) {
          evidence.push(['Bildbeschreibung', fromDescription]);
        }
        cell.replaceChildren();
        const list = document.createElement('dl');
        for (const [label,value] of evidence) {
          const term = document.createElement('dt');
          term.textContent = label;
          const description = document.createElement('dd');
          description.textContent = value;
          list.append(term, description);
        }
        if (evidence.length) cell.append(list);
        if (keywords.length) {
          const values = document.createElement('div');
          values.textContent = keywords.join(' · ');
          cell.append(values);
        }
        if (!cell.hasChildNodes()) cell.textContent = '—';
      }
    };
    apply(image);
    status.textContent = image.notice ?? '';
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
