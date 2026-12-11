import type { MediaImportPreview, MediaImportResult } from './media-import.ts';

const refreshButton = document.querySelector<HTMLButtonElement>('#refresh')!;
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
let ready = 0;

async function request<T>(action: 'preview' | 'import', options?: RequestInit): Promise<T> {
  const response = await fetch(`/__media-import/${action}`, options);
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
  const date = displayDate(file?.event.date);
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
  ready = preview.files.filter(file => !file.reason).length;
  renderGalleries(preview.galleries ?? [], preview.files);
  files.replaceChildren(...preview.files.map(file => {
    const row = rowTemplate.content.firstElementChild!.cloneNode(true) as HTMLLIElement;
    row.querySelector('img')!.src = imageUrl(file.name);
    row.querySelector('[data-field="name"]')!.textContent = file.name;
    row.querySelector('[data-field="target"]')!.textContent = file.target || '';
    row.querySelector('[data-field="status"]')!.textContent = file.reason
      ? `Bleibt in der Inbox: ${file.reason}`
      : `Bereit · Datum aus ${dateSources.get(file.dateSource ?? '') || 'EXIF'}`;
    const issueStatus = row.querySelector('[data-field="status"]')!;
    if (file.issueMatches) {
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
  notice.textContent = preview.files.length ? '' : 'Die Inbox enthält keine unterstützten Bilder.';
}

async function refresh() {
  ready = 0;
  notice.textContent = 'Inbox wird geprüft …';
  renderPreview(await request<MediaImportPreview>('preview'));
}

async function act(action: () => Promise<void>) {
  refreshButton.disabled = true;
  importButton.disabled = true;
  try {
    await action();
  } catch (error) {
    notice.textContent = error instanceof Error ? error.message : String(error);
  } finally {
    refreshButton.disabled = false;
    importButton.disabled = ready === 0;
    importButton.textContent = ready === 1 ? '1 Bild importieren' : `${ready || ''} Bilder importieren`.trim();
  }
}

refreshButton.addEventListener('click', () => act(refresh));
importButton.addEventListener('click', () => act(async () => {
  notice.textContent = 'Bilder werden importiert …';
  let outcome;
  try {
    outcome = await request<MediaImportResult>('import', { method: 'POST', headers: { 'X-Import-Revision': revision } });
  } catch (error) {
    await refresh();
    throw error;
  }

  const entries = [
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
  notice.textContent = `Importiert: ${outcome.imported.length}. In der Inbox verblieben: ${outcome.skipped.length}.`;
}));

act(refresh);
