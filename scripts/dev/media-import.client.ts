import { nextEventDay } from '../../src/lib/event-date.ts';
import { showWebsite } from './website-release.client.ts';
import { resolveConflicts, type Decision } from './media-resolution.ts';
import type { syncEventGallery } from '../event/gallery.ts';
import type { MediaImportPreview, MediaImportResult } from './media-import.ts';

const refreshButton = document.querySelector<HTMLButtonElement>('#refresh')!;
const selectAll = document.querySelector<HTMLInputElement>('#select-all')!;
const importButton = document.querySelector<HTMLButtonElement>('#import')!;
const notice = document.querySelector('#notice')!;
const files = document.querySelector('#files')!;
const rowTemplate = document.querySelector<HTMLTemplateElement>('#row')!;
const result = document.querySelector<HTMLElement>('#result')!;
const changes = document.querySelector('#changes')!;
const galleryPreview = document.querySelector<HTMLElement>('#gallery-preview')!;
const galleries = document.querySelector('#galleries')!;
const galleryTemplate = document.querySelector<HTMLTemplateElement>('#gallery')!;
const galleryImageTemplate = document.querySelector<HTMLTemplateElement>('#gallery-image')!;
const galleryCaptionIconTemplate = document.querySelector<HTMLTemplateElement>('#gallery-caption-icon')!;
const dateSources = new Map([
  ['filename', 'Dateiname'],
  ['title', 'Bildtitel'],
]);
const euro = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
let revision = '';
const eventSelect = document.querySelector<HTMLSelectElement>('#event')!;
let current: MediaImportPreview | undefined;
const overnight = document.querySelector<HTMLSelectElement>('#overnight')!;
const overnightNote = document.querySelector<HTMLElement>('#overnight-note')!;

const conflicts = document.querySelector<HTMLElement>('#conflicts')!;
const groups = document.querySelector<HTMLElement>('#conflict-groups')!;
const order = document.querySelector<HTMLOListElement>('#order')!;
const resolveButton = document.querySelector<HTMLButtonElement>('#resolve')!;
const hint = document.querySelector('#resolution-hint')!;
const actions = { before: 'Davor einfügen', replace: 'Bestand ersetzen', after: 'Danach einfügen', keep: 'Bestand behalten' };

function decisions(): Decision[] {
  return Array.from(groups.querySelectorAll<HTMLInputElement>('input:checked'), input => ({
    name: input.dataset.file!, action: input.value as Decision['action'], original: input.dataset.original,
  })).filter(item => item.action);
}

function showOrder() {
  order.replaceChildren();
  resolveButton.disabled = true;
  const chosen = decisions();
  hint.textContent = 'Wähle für jedes Bild, wie du damit verfahren möchtest.';
  if (!chosen.length || !current) return;
  try {
    const steps = resolveConflicts(current.files, chosen);
    for (const step of steps) {
      const row = document.createElement('li');
      const code = document.createElement('code');
      code.textContent = step.target.split('/').pop()!;
      row.append(code, ' · ', step.name, ' · ', actions[step.action]);
      order.append(row);
    }
    const moved = steps.some(s => (s.action === 'keep' || s.action === 'replace') && s.target !== s.original);
    hint.textContent = [
      moved ? 'Bei verschobenem Bestand folgen vorhandene MDX-Bildpfade und die zugehörige Markdown-Datei dem Motiv.' : '',
      'Betroffene Originale werden unter .backups/media-import/ gesichert. Neue Motive erscheinen erst nach dem Galerieabgleich auf der Eventseite.',
    ].filter(Boolean).join(' ');
    resolveButton.disabled = false;
  } catch (error) {
    hint.textContent = String(error);
  }
}

function renderConflicts(preview: MediaImportPreview, date: string) {
  groups.replaceChildren();
  const byTarget = new Map<string, HTMLElement>();
  const entries = preview.files.filter(file => date && file.event.date === date && file.conflict)
    .sort((a, b) => a.target!.localeCompare(b.target!));
  entries.forEach((file, index) => {
    const target = file.target!;
    const existing = file.conflict!.existing;
    let group = byTarget.get(target);
    if (!group) {
      group = document.createElement('section');
      const title = document.createElement('h3');
      title.textContent = target.split('/').pop()!;
      group.append(title);
      if (existing) {
        const image = new Image();
        image.src = existingImageUrl(target);
        image.alt = 'Bestand ' + target;
        const previous = document.createElement('div');
        previous.append(image, 'Bestand am ursprünglichen Ziel');
        group.append(previous);
      } else group.append('Mehrere Dateien in der Inbox haben denselben Zielnamen.');
      byTarget.set(target, group);
      groups.append(group);
    }
    const card = document.createElement('div');
    const image = new Image();
    image.src = imageUrl(file.name);
    image.alt = file.name;
    const field = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = file.name;
    field.append(legend);
    const options = existing ? ['', 'before', 'after'] as const : ['', 'after'] as const;
    function choice(action: Decision['action'] | '', original?: string, motif?: string) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'conflict-' + index;
      input.dataset.file = file.name;
      input.value = action;
      input.checked = !action;
      if (original) {
        input.dataset.original = original;
        const thumbnail = new Image();
        thumbnail.src = existingImageUrl(original);
        thumbnail.alt = '';
        const text = document.createElement('span');
        const filename = document.createElement('code');
        filename.textContent = original.split('/').pop()!;
        text.append(motif || 'Ohne Motivbezeichnung', filename);
        label.className = 'replacement';
        label.append(input, thumbnail, text);
        input.setAttribute('aria-label', [actions.replace, motif, filename.textContent].filter(Boolean).join(' · '));
      } else {
        label.append(input, action ? existing ? actions[action] : 'Freie Folgezeit verwenden' : 'In der Inbox lassen');
      }
      field.append(label);
    }
    for (const action of options) choice(action);
    if (existing) {
      const replacements = file.conflict!.replacements;
      const prompt = document.createElement('strong');
      prompt.textContent = replacements?.length
        ? 'Welches Motiv ersetzen?'
        : 'Motivauswahl fehlt. Bitte Dev-Server neu starten und Vorschau aktualisieren.';
      field.append(prompt);
      for (const item of replacements ?? []) choice('replace', item.target, item.motif);
    }
    card.append(image, field);
    group.append(card);
  });
  conflicts.hidden = !entries.length;
  showOrder();
}

groups.addEventListener('change', showOrder);

function selectableBoxes() {
  return files.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:enabled');
}

function selection() {
  return Array.from(files.querySelectorAll<HTMLInputElement>('input:checked:enabled'), box => box.value);
}

function updateButton() {
  const count = selection().length;
  const total = selectableBoxes().length;
  selectAll.disabled = total === 0;
  selectAll.checked = total > 0 && count === total;
  selectAll.indeterminate = count > 0 && count < total;
  importButton.disabled = count === 0;
  importButton.textContent = count === 1 ? '1 Bild importieren' : count ? `${count} Bilder importieren` : 'Bilder importieren';
}

async function request<T>(action: 'preview' | 'import' | `gallery-directory?date=${string}` | `gallery?date=${string}`, options?: RequestInit): Promise<T> {
  const query = (action === 'preview' || action === 'import') && overnight.value && eventSelect.value
    ? '?' + new URLSearchParams({ overnight: eventSelect.value, until: overnight.value }) : '';
  const response = await fetch(`/__media-import/${action}${query}`, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

function renderFields(list: HTMLElement, fields: [string, string | undefined][]) {
  for (const [label, value] of fields) {
    if (!value) continue;
    const term = document.createElement('dt');
    const description = document.createElement('dd');
    term.textContent = label;
    description.textContent = value;
    list.append(term, description);
  }
  list.hidden = list.childElementCount === 0;
}

function existingImageUrl(existing: string) {
  return '/__media-import/image?' + new URLSearchParams({ existing });
}

function imageUrl(name: string) {
  return `/__media-import/image?${new URLSearchParams({ name })}`;
}

function displayDate(date?: string) {
  return date?.split('-').reverse().join('.');
}

function isTicket(file: MediaImportPreview['files'][number]) {
  return file.event.ticketFront || file.isTicket;
}

type CaptionPart = { icon?: string; label?: string; value?: string };

function galleryCaption(file: MediaImportPreview['files'][number] | undefined, captureTime?: string): CaptionPart[] {
  const date = displayDate(file?.followingDay ?? file?.event.date);
  const dateParts = date ? [{ icon: 'calendar', label: 'Datum', value: date }] : [];
  if (file && isTicket(file)) {
    const { price } = file.event;
    const parts: CaptionPart[] = [...dateParts, { icon: 'ticket', label: 'Ticket' }];
    if (price !== undefined) parts.push({ value: euro.format(price) });
    if (file.startTime) parts.push({ icon: 'clock', label: 'Konzertbeginn', value: file.startTime });
    return parts;
  }

  const time = { icon: 'clock', label: 'Aufnahmezeit', value: captureTime ?? 'Aufnahmezeit fehlt' };
  if (!file?.isPhoto) return [time];
  const camera = new Map(file.camera);
  return [
    ...dateParts,
    time,
    { icon: 'camera', label: 'Kamera', value: camera.get('Kamera / Scanner') },
    { icon: 'aperture', label: 'Blende', value: camera.get('Blende') },
    { icon: 'timer', label: 'Belichtungszeit', value: camera.get('Belichtungszeit') },
    { icon: 'gauge', label: 'ISO', value: camera.get('ISO') },
    { value: file.credit && `Foto: ${file.credit.creator}` },
  ].filter(part => part.value);
}

function renderGalleryCaption(caption: HTMLElement, parts: CaptionPart[]) {
  for (const { icon, label, value } of parts) {
    if (!icon && !value) continue;
    const item = document.createElement('span');
    item.className = 'gallery-caption-part';
    if (icon && label) {
      const svg = galleryCaptionIconTemplate.content.firstElementChild!.cloneNode(true) as SVGSVGElement;
      svg.setAttribute('aria-label', label);
      svg.querySelector('use')!.setAttribute('href', `#gallery-icon-${icon}`);
      item.append(svg);
    }
    if (value !== undefined) item.append(value);
    caption.append(item);
  }
}

function renderGalleries(groups: MediaImportPreview['galleries'], files: MediaImportPreview['files']) {
  const filesByName = new Map(files.map(file => [file.name, file]));
  galleries.replaceChildren(...groups.map(group => {
    const gallery = galleryTemplate.content.firstElementChild!.cloneNode(true) as HTMLElement;
    const heading = [displayDate(group.date), group.name, group.city, group.venue].filter(Boolean).join(' · ');
    gallery.querySelector('h3')!.textContent = heading || 'Event noch offen';
    const images = group.images.map(({ name, caption }) => {
      const figure = galleryImageTemplate.content.firstElementChild!.cloneNode(true) as HTMLElement;
      const img = figure.querySelector('img')!;
      img.src = imageUrl(name);
      img.alt = name;
      renderGalleryCaption(figure.querySelector('figcaption')!, galleryCaption(filesByName.get(name), caption));
      return figure;
    });
    gallery.querySelector('.gallery-photos')!.replaceChildren(...images);
    return gallery;
  }));
  galleryPreview.hidden = groups.length === 0;
}

function renderPreview(preview: MediaImportPreview) {
  revision = preview.revision;
  current = preview;
  const previous = eventSelect.value || new URL(location.href).searchParams.get('date') || '';
  eventSelect.replaceChildren(new Option('Event wählen …', ''), ...preview.events.map(({ date, title }) =>
    new Option(`${displayDate(date)} · ${title}`, date)));
  if (preview.events.some(event => event.date === previous)) eventSelect.value = previous;
  document.querySelector<HTMLElement>('#issues-warning')!.hidden = !preview.issuesUnavailable;
  renderFiles(preview);
}

function renderFiles(preview: MediaImportPreview) {
  const date = eventSelect.value;
  const hasPage = preview.events.some(event => event.date === date && event.hasPage);
  document.querySelector<HTMLElement>('#overnight-options')!.hidden = !hasPage;
  document.querySelector('#overnight-date')!.textContent = hasPage ? 'am ' + displayDate(nextEventDay(date)) : '';
  const extra = preview.files.filter(file => file.followingDay).length;
  overnightNote.textContent = preview.overnight
    ? `Folgetag · ${extra} mit „Foto“ markierte Aufnahmen. Prüfe die Motive vor der Auswahl. Aufnahmedatum und Uhrzeit bleiben erhalten.`
    : '';
  showGalleryStep(preview, date);
  renderConflicts(preview, date);
  importButton.hidden = !conflicts.hidden && !preview.files.some(file => file.event.date === date && !file.reason);
  renderGalleries(preview.galleries.filter(group => !date || group.date === date), preview.files);
  const ordered = preview.overnight
    ? [...preview.files].sort((a, b) => (a.target ?? '~').localeCompare(b.target ?? '~'))
    : preview.files;
  files.replaceChildren(...ordered.map(file => {
    const row = rowTemplate.content.firstElementChild!.cloneNode(true) as HTMLLIElement;
    const box = row.querySelector('input')!;
    box.value = file.name;
    box.disabled = !date || file.event.date !== date || !!file.reason;
    row.querySelector('img')!.src = imageUrl(file.name);
    row.querySelector('[data-field="name"]')!.textContent = file.name;
    row.querySelector('[data-field="target"]')!.textContent = file.target || '';
    row.querySelector('[data-field="status"]')!.textContent = file.conflict && date === file.event.date
      ? 'Entscheidung oben unter „Zielkonflikte auflösen“'
      : file.reason
      ? `Bleibt in der Inbox: ${file.reason}`
      : `${!date ? 'Event wählen' : box.disabled ? 'Anderes Datum' : 'Bereit'} · Datum aus ${dateSources.get(file.dateSource ?? '') || 'EXIF'}`;
    const issueStatus = row.querySelector('[data-field="status"]')!;
    if (file.followingDay) issueStatus.prepend('Folgetag · ' + displayDate(file.followingDay) + ' · ');
    if (!preview.issuesUnavailable && file.issueMatches) {
      if (!file.issueMatches.length) issueStatus.append(' · Kein passendes Event-Issue gefunden.');
      for (const {issue, confirmed} of file.issueMatches) {
        const link = document.createElement('a');
        link.href = issue.url;
        link.textContent = '#' + issue.number + ' ' + issue.title;
        issueStatus.append(confirmed ? ' · Event-Issue: ' : ' · Möglicher Treffer: ', link);
      }
    }
    const event = file.event;
    const eventFields = row.querySelector<HTMLElement>('[data-field="event"]')!;
    renderFields(eventFields, [
      ['Artist oder Festival', event.name],
      ['Stadt', event.city],
      ['Venue', event.venue],
      ['Land', event.country],
      ['Kategorie', event.category],
      ['Datumsvorschlag', displayDate(event.date)],
      ['Eventjahr', event.year],
      ['Konflikt beim Eventjahr', event.yearIssue],
      ['Uhrzeit im Bildzeitstempel', event.imageTime],
      ['Ticketpreis', event.price === undefined ? undefined : euro.format(event.price)],
      ['Bildtyp', isTicket(file) ? 'Ticket' : file.isPhoto ? 'Foto (Schlagwort)' : undefined],
      ['Hinweis zum Preis', event.priceIssue],
    ]);
    row.querySelector<HTMLElement>('.event-preview')!.hidden = eventFields.hidden;
    const camera = row.querySelector<HTMLElement>('[data-field="camera"]')!;
    renderFields(camera, file.camera ?? []);
    row.querySelector<HTMLElement>('.camera-preview')!.hidden = camera.hidden;
    renderFields(row.querySelector<HTMLElement>('[data-field="metadata"]')!, file.metadata);
    row.classList.toggle('skipped', Boolean(file.reason));
    return row;
  }));
  const stale = preview.files.some(file => file.target && file.reason && !file.conflict
    && file.reason.includes('bereits vorhanden oder eingeplant'));
  notice.textContent = stale
    ? 'Die Konfliktvorschau fehlt. Starte den Dev-Server neu und aktualisiere die Vorschau.'
    : preview.files.length ? '' : 'Die Inbox enthält keine unterstützten Bilder.';
}

async function refresh() {
  current = undefined;
  syncSection.hidden = true;
  showWebsite('', '');
  conflicts.hidden = true;
  groups.replaceChildren();
  files.replaceChildren();
  galleryPreview.hidden = true;
  notice.textContent = 'Inbox wird geprüft …';
  const preview = await request<MediaImportPreview>('preview');
  if (overnight.value && !preview.overnight) {
    overnight.value = '';
    renderPreview(preview);
    notice.textContent = 'Für die Zuordnung nach Mitternacht bitte den Dev-Server neu starten.';
    return;
  }
  renderPreview(preview);
}

async function act(action: () => Promise<void>) {
  overnight.disabled = true;
  refreshButton.disabled = true;
  selectAll.disabled = true;
  eventSelect.disabled = true;
  syncSection.inert = true;
  conflicts.inert = true;
  files.setAttribute('inert', '');
  importButton.disabled = true;
  try {
    await action();
  } catch (error) {
    notice.textContent = error instanceof Error ? error.message : String(error);
  } finally {
    overnight.disabled = false;
    refreshButton.disabled = false;
    syncSection.inert = false;
    conflicts.inert = false;
    files.removeAttribute('inert');
    eventSelect.disabled = !current?.events.length;
    updateButton();
  }
}

eventSelect.addEventListener('change', () => {
  const url = new URL(location.href);
  if (eventSelect.value) url.searchParams.set('date', eventSelect.value);
  else url.searchParams.delete('date');
  history.replaceState(history.state, '', url);
  if (overnight.value) {
    overnight.value = '';
    return act(refresh);
  }
  if (current) renderFiles(current);
  updateButton();
});
overnight.addEventListener('change', () => act(async () => {
  const selected = new Set(selection());
  await refresh();
  for (const box of selectableBoxes()) box.checked = selected.has(box.value);
}));
selectAll.addEventListener('change', () => {
  for (const box of selectableBoxes()) box.checked = selectAll.checked;
  updateButton();
});
files.addEventListener('change', updateButton);
refreshButton.addEventListener('click', () => act(refresh));
type ImportInput = { date: string; names: string[] } | { date: string; decisions: Decision[] };
const review = document.querySelector<HTMLDialogElement>('#import-review')!;
const confirmButton = review.querySelector<HTMLButtonElement>('#review-confirm')!;
const cancelButton = review.querySelector<HTMLButtonElement>('#review-cancel')!;
let pending: ImportInput | undefined;

function reviewImport(input: ImportInput) {
  if (!current || review.open) return;
  const resolving = 'decisions' in input;
  const count = resolving ? input.decisions.length : input.names.length;
  if (!count) return;
  const rows = resolving
    ? resolveConflicts(current.files, input.decisions).map(step => ({
        name: step.action === 'keep' ? step.original.split('/').pop()! : step.name,
        src: step.action === 'keep' ? existingImageUrl(step.original) : imageUrl(step.name),
        action: actions[step.action], target: step.target,
        previous: step.action === 'replace' ? step.original : undefined,
      }))
    : current.files.filter(file => input.names.includes(file.name)).map(file => ({
        name: file.name, src: imageUrl(file.name), target: file.target!, previous: undefined,
        action: file.followingDay ? 'Folgetag ' + displayDate(file.followingDay) : 'Importieren',
      }));
  if (current.overnight) rows.sort((a, b) => a.target.localeCompare(b.target));
  review.querySelector('#review-event')!.textContent = eventSelect.selectedOptions[0].text;
  review.querySelector('#review-destination')!.textContent = 'src/content/gallery/' + input.date.replaceAll('-', '/') + '/';
  review.querySelector('#review-items')!.replaceChildren(...rows.map(row => {
    const item = document.createElement('li');
    const image = new Image();
    image.src = row.src;
    image.alt = '';
    const details = document.createElement('div');
    const action = document.createElement('strong');
    action.textContent = row.action;
    const target = document.createElement('code');
    target.textContent = row.target?.split('/').pop() ?? '';
    if (row.previous) {
      const previous = new Image();
      previous.src = existingImageUrl(row.previous);
      previous.alt = 'Bisheriges Motiv';
      const original = document.createElement('code');
      original.textContent = 'Bisher · ' + row.previous.split('/').pop();
      details.append(previous, original);
    }
    details.append(action, ' · ', row.name, target);
    item.append(image, details);
    return item;
  }));
  const note = review.querySelector<HTMLElement>('#review-note')!;
  note.hidden = !resolving;
  note.textContent = resolving ? hint.textContent : '';
  confirmButton.textContent = count === 1 ? '1 Bild übernehmen' : `${count} Bilder übernehmen`;
  pending = input;
  review.showModal();
}

importButton.addEventListener('click', () => reviewImport({ date: eventSelect.value, names: selection() }));
resolveButton.addEventListener('click', () => reviewImport({ date: eventSelect.value, decisions: decisions() }));
cancelButton.addEventListener('click', () => review.close());
review.addEventListener('close', () => { if (!review.open) pending = undefined; });
confirmButton.addEventListener('click', () => {
  if (!pending || !review.open) return;
  const input = pending;
  pending = undefined;
  review.close();
  act(() => submitImport(input));
});

async function submitImport(input: ImportInput) {
  notice.textContent = 'Bilder werden importiert …';
  let outcome;
  try {
    outcome = await request<MediaImportResult>('import', {
      method: 'POST', headers: { 'X-Import-Revision': revision, 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  } catch (error) {
    await refresh();
    throw error;
  }

  // Only the server knows the final filenames after conflict resolution.
  if (outcome.imported.length) {
    const photos = new Set(current?.files.filter(file => file.isPhoto).map(file => file.name));
    const names = outcome.imported.flatMap(file =>
      photos.has(file.name) && file.target ? [file.target.split('/').pop()!] : []);
    try {
      localStorage.setItem('mysteryland:recap:' + input.date, JSON.stringify(names));
    } catch {
      console.warn('Fotoauswahl für den Rückblick konnte nicht gespeichert werden.');
    }
  }

  const entries = [
    ...(outcome.backup ? ['Sicherung: ' + outcome.backup] : []),
    ...outcome.imported.map(file => `${file.name} → ${file.target}`),
    ...outcome.skipped.map(file => `${file.name} bleibt in der Inbox: ${file.reason}`),
  ];
  changes.replaceChildren(...entries.map(text => {
    const item = document.createElement('li');
    item.textContent = text;
    return item;
  }));
  result.hidden = false;
  await refresh();
  notice.textContent = `Importiert: ${outcome.imported.length}. In der Inbox verblieben: ${files.childElementCount}.`;
}

const syncSection = document.querySelector<HTMLElement>('#gallery-sync')!;
const syncDialog = document.querySelector<HTMLDialogElement>('#sync-review')!;
const syncPreview = document.querySelector<HTMLButtonElement>('#sync-preview')!;
const syncStatus = document.querySelector('#sync-status')!;
const syncConfirm = document.querySelector<HTMLButtonElement>('#sync-confirm')!;
const syncCancel = document.querySelector<HTMLButtonElement>('#sync-cancel')!;
const localEvent = document.querySelector<HTMLAnchorElement>('#local-event')!;
type GalleryPreview = ReturnType<typeof syncEventGallery>;

function showGalleryStep(preview: MediaImportPreview, date: string) {
  const event = preview.events.find(item => item.date === date);
  syncSection.hidden = !event || event.hasPage === false;
  showWebsite(event?.hasPage && !event.missingDirectory ? date : '', eventSelect.selectedOptions[0]?.text ?? '');
  const outdated = event && event.hasPage === undefined;
  syncPreview.disabled = !!outdated;
  syncPreview.textContent = event?.missingDirectory ? 'Galerieordner anlegen' : 'Galerieabgleich prüfen';
  syncPreview.setAttribute('aria-haspopup', event?.missingDirectory ? 'false' : 'dialog');
  syncStatus.textContent = outdated ? 'Für den Galerieabgleich bitte den Dev-Server neu starten und die Vorschau aktualisieren.' : '';
  if (event?.missingDirectory) {
    syncStatus.textContent = 'Galerieordner fehlt: src/content/gallery/' + date.replaceAll('-', '/') + '/';
  }
  localEvent.href = `/events/${date.slice(0, 4)}/${date}/`;
}

function showGalleryReview(date: string, preview: GalleryPreview) {
  const count = preview.items.filter(item => item.added).length;
  const total = preview.imageCount === 1 ? '1 Bild' : preview.imageCount + ' Bilder';
  syncDialog.querySelector('#sync-event')!.textContent = eventSelect.selectedOptions[0].text;
  syncDialog.querySelector('#sync-summary')!.textContent = preview.changed
    ? `${preview.eventFile} · ${total}, davon ${count} neu. Nur die lokale Eventdatei wird geändert.`
    : 'Die lokale Galerie ist bereits aktuell.';
  syncDialog.querySelector('#sync-items')!.replaceChildren(...preview.items.map(item => {
    const row = document.createElement('li');
    const image = new Image();
    image.src = existingImageUrl(date.replaceAll('-', '/') + '/' + item.filename);
    image.alt = item.alt ?? '';
    const details = document.createElement('div');
    const description = document.createElement('strong');
    description.textContent = (item.added ? 'Neu · ' : '') + (item.alt || 'Keine Bildbeschreibung');
    const filename = document.createElement('code');
    filename.textContent = item.filename;
    const credit = document.createElement('small');
    credit.textContent = item.credit ? 'Foto · ' + item.credit.creator : 'Kein Fotocredit';
    details.append(description, filename, credit);
    row.append(image, details);
    return row;
  }));
  const details = syncDialog.querySelector('details')!;
  details.open = false;
  details.hidden = !preview.changed;
  syncDialog.querySelector('#sync-imports')!.textContent = preview.newImports.join('\n') || 'Keine';
  syncDialog.querySelector('#sync-before')!.textContent = preview.before;
  syncDialog.querySelector('#sync-after')!.textContent = preview.after;
  syncCancel.textContent = preview.changed ? 'Abbrechen' : 'Schließen';
  syncConfirm.hidden = !preview.changed;
  syncConfirm.disabled = !preview.changed;
  syncConfirm.onclick = () => {
    if (!syncDialog.open || !preview.changed || date !== eventSelect.value) return;
    syncDialog.close();
    act(async () => {
      syncStatus.textContent = 'Galerie wird aktualisiert …';
      try {
        const saved = await request<GalleryPreview>(`gallery?date=${date}`, {
          method: 'POST', headers: { 'X-Gallery-Revision': preview.revision },
        });
        syncStatus.textContent = `${saved.eventFile} gespeichert. Prüfe das Ergebnis auf der lokalen Eventseite.`;
        showWebsite(date, eventSelect.selectedOptions[0].text);
        requestAnimationFrame(() => localEvent.focus());
      } catch (error) {
        syncStatus.textContent = error instanceof Error ? error.message : String(error);
      }
    });
  };
  syncDialog.showModal();
}

syncCancel.addEventListener('click', () => syncDialog.close());
syncPreview.addEventListener('click', () => act(async () => {
  const date = eventSelect.value;
  syncStatus.textContent = 'Galerie wird geprüft …';
  try {
    const event = current?.events.find(item => item.date === date);
    if (current && event?.missingDirectory) {
      syncStatus.textContent = 'Galerieordner wird angelegt …';
      await request(`gallery-directory?date=${date}`, { method: 'POST' });
      event.missingDirectory = false;
      showGalleryStep(current, date);
      syncStatus.textContent = 'Galerieordner angelegt. Importiere jetzt die Bilder aus der Inbox.';
      return;
    }
    const preview = await request<GalleryPreview>(`gallery?date=${date}`);
    syncStatus.textContent = '';
    syncSection.inert = false;
    showGalleryReview(date, preview);
  } catch (error) {
    syncStatus.textContent = error instanceof Error ? error.message : String(error);
  }
}));

act(refresh);
