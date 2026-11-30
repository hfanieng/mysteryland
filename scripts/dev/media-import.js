const refreshButton = document.querySelector('#refresh');
const importButton = document.querySelector('#import');
const notice = document.querySelector('#notice');
const files = document.querySelector('#files');
const rowTemplate = document.querySelector('#row');
const result = document.querySelector('#result');
const changes = document.querySelector('#changes');
const dateSources = new Map([
  ['filename', 'Dateiname'],
  ['title', 'Bildtitel'],
]);
let revision;
let ready = 0;

async function request(action, options) {
  const response = await fetch(`/__media-import/${action}`, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

function renderPreview(preview) {
  revision = preview.revision;
  ready = preview.files.filter(file => !file.reason).length;
  files.replaceChildren(...preview.files.map(file => {
    const row = rowTemplate.content.firstElementChild.cloneNode(true);
    row.querySelector('img').src = `/__media-import/image?${new URLSearchParams({ name: file.name })}`;
    row.querySelector('[data-field="name"]').textContent = file.name;
    row.querySelector('[data-field="target"]').textContent = file.target || '';
    row.querySelector('[data-field="status"]').textContent = file.reason
      ? `Bleibt in der Inbox: ${file.reason}`
      : `Bereit · Datum aus ${dateSources.get(file.dateSource) || 'EXIF'}`;
    row.classList.toggle('skipped', Boolean(file.reason));
    return row;
  }));
  notice.textContent = preview.files.length ? '' : 'Die Inbox enthält keine unterstützten Bilder.';
}

async function refresh() {
  ready = 0;
  notice.textContent = 'Inbox wird geprüft …';
  renderPreview(await request('preview'));
}

async function act(action) {
  refreshButton.disabled = true;
  importButton.disabled = true;
  try {
    await action();
  } catch (error) {
    notice.textContent = error.message;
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
    outcome = await request('import', { method: 'POST', headers: { 'X-Import-Revision': revision } });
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
