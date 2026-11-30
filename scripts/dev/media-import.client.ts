import type { MediaImportPreview, MediaImportResult } from './media-import.ts';

const refreshButton = document.querySelector<HTMLButtonElement>('#refresh')!;
const importButton = document.querySelector<HTMLButtonElement>('#import')!;
const notice = document.querySelector('#notice')!;
const files = document.querySelector('#files')!;
const rowTemplate = document.querySelector<HTMLTemplateElement>('#row')!;
const result = document.querySelector<HTMLElement>('#result')!;
const changes = document.querySelector('#changes')!;
const dateSources = new Map([
  ['filename', 'Dateiname'],
  ['title', 'Bildtitel'],
]);
let revision = '';
let ready = 0;

async function request<T>(action: 'preview' | 'import', options?: RequestInit): Promise<T> {
  const response = await fetch(`/__media-import/${action}`, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

function renderPreview(preview: MediaImportPreview) {
  revision = preview.revision;
  ready = preview.files.filter(file => !file.reason).length;
  files.replaceChildren(...preview.files.map(file => {
    const row = rowTemplate.content.firstElementChild!.cloneNode(true) as HTMLLIElement;
    row.querySelector('img')!.src = `/__media-import/image?${new URLSearchParams({ name: file.name })}`;
    row.querySelector('[data-field="name"]')!.textContent = file.name;
    row.querySelector('[data-field="target"]')!.textContent = file.target || '';
    row.querySelector('[data-field="status"]')!.textContent = file.reason
      ? `Bleibt in der Inbox: ${file.reason}`
      : `Bereit · Datum aus ${dateSources.get(file.dateSource ?? '') || 'EXIF'}`;
    const metadata = row.querySelector<HTMLElement>('[data-field="metadata"]')!;
    const fields = file.metadata ?? [];
    for (const [label, value] of fields) {
      const term = document.createElement('dt');
      const description = document.createElement('dd');
      term.textContent = label;
      description.textContent = value;
      metadata.append(term, description);
    }
    metadata.hidden = fields.length === 0;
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
