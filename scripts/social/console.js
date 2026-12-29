const $ = (id) => document.getElementById(id);
let draft;
let selection;
let busy = false;
const destinations = { facebook: 'https://www.facebook.com/', instagram: 'https://www.instagram.com/', whatsapp: 'https://web.whatsapp.com/' };
const names = { facebook: 'Facebook', instagram: 'Instagram', whatsapp: 'WhatsApp-Status' };
const facebookAccounts = [
  { label: 'Heiko Fanieng · Privatprofil', url: 'https://www.facebook.com/heiko.fanieng' },
  { label: 'Mysteryland1909 · Page', url: 'https://www.facebook.com/Mysteryland1909' },
];
const endpoint = (key = selection) => `/__social/draft?date=${encodeURIComponent(key.date)}&phase=${key.phase}`;
async function request(url, input) {
  const result = await fetch(url, input ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) } : {});
  const data = await result.json();
  if (!result.ok) throw new Error(data.error);
  return data;
}
async function run(action) {
  if (busy) return;
  busy = true;
  $('story').inert = true;
  for (const id of ['event', 'phase', 'load', 'generate']) $(id).disabled = true;
  $('notice').textContent = 'Wird verarbeitet …';
  try { await action(); $('notice').textContent = 'Bereit. Bitte Beiträge und Medien sorgfältig prüfen.'; }
  catch (error) { $('notice').textContent = error.message; }
  finally {
    busy = false;
    $('story').inert = false;
    for (const id of ['event', 'phase', 'load']) $(id).disabled = false;
    updateGenerate();
  }
}
function el(tag, text, parent) { const node = document.createElement(tag); if (tag === 'button') node.className = 'button'; if (text) node.textContent = text; parent?.append(node); return node; }
function field(title, value, parent, multiline = false) {
  const label = el('label', title, parent); const input = el(multiline ? 'textarea' : 'input', '', label); input.value = value; if (multiline) input.rows = 7; return input;
}
function accountField(platform, value, parent) {
  if (platform !== 'facebook') return field('Zielprofil / Konto', value, parent);
  const label = el('label', 'Zielprofil / Konto', parent);
  const select = el('select', '', label);
  el('option', 'Bitte Facebook-Ziel auswählen', select).value = '';
  for (const account of facebookAccounts) el('option', account.label, select).value = account.url;
  // Preserve previously saved free-text values without silently choosing a different account.
  if (value && !facebookAccounts.some(account => account.url === value)) {
    const previous = el('option', `Bisheriger Wert: ${value} · bitte neu auswählen`, select);
    previous.value = value;
    previous.disabled = true;
  }
  select.value = value;
  return select;
}
function render() {
  $('generator').hidden = Boolean(draft);
  $('posts').replaceChildren();
  if (!draft) return;
  const source = el('p', 'Öffentliche Eventseite: ', $('posts'));
  const link = el('a', draft.url, source); link.href = draft.url; link.target = '_blank'; link.rel = 'noreferrer';
  const restart = el('button', 'Neue Beitragsrunde · bisherigen Stand archivieren', $('posts'));
  restart.onclick = () => run(async () => { await request(endpoint(), { action: 'archive', revision: draft.revision }); await load(); });
  for (const [platform, post] of Object.entries(draft.posts)) {
    $('posts').append(renderPost(platform, post));
  }
}
function renderPost(platform, post) {
  const section = el('section'); section.setAttribute('aria-label', names[platform]);
  el('h2', names[platform], section);
  if (platform === 'instagram') {
    const guide = el('details', '', section);
    el('summary', 'Feed-Beitrag → Story → Highlight „Konzerte“', guide);
    el('p', 'Highlights enthalten Stories, keine Feed-Beiträge. Ein veröffentlichter Beitrag wird nicht automatisch als Story oder auf Threads geteilt.', guide);
    const steps = el('ol', '', guide);
    for (const step of [
      'Veröffentlichten Beitrag öffnen. Fehlt im Web unter Teilen die Option „Zu deiner Story hinzufügen“, den Beitrag in der Instagram-App öffnen und dort über das Papierflieger-Symbol zur Story hinzufügen.',
      'Story-Vorschau und Publikum prüfen und die konkrete Story separat freigeben, bevor sie veröffentlicht wird. Der Feed-Beitrag bleibt bestehen.',
      'Die veröffentlichte Story in der App über „Highlight“ dem Highlight „Konzerte“ zuordnen. Alternativ im Web: Profil → Konzerte → Menü → Bearbeiten → Weiter → Stories; die verfügbare Story auswählen und die Änderung abschließen.',
      'Bei späterer Zuordnung muss die Story im Story-Archiv verfügbar sein. Veröffentlichung der Story und Aufnahme ins Highlight getrennt prüfen; der gespeicherte Feed-Beleg bestätigt diese Schritte nicht.',
    ]) el('li', step, steps);
    el('p', 'WebUI bei @heikofanieng am 28.09.2026 geprüft: Highlight-Bearbeitung vorhanden, Beitrag-zu-Story im Teilen-Dialog nicht angeboten. Verfügbarkeit bei jeder Durchführung prüfen.', guide);
  }
  el('p', post.publication ? `Veröffentlicht · ${post.publication.receipt}` : post.approval ? 'Freigegeben · gespeicherter Stand' : 'Entwurf · Freigabe ausstehend', section).className = 'state';
  const text = field('Beitrag inklusive Hashtags und Links', post.text, section, true);
  const account = accountField(platform, post.account, section);
  const visibility = field('Sichtbarkeit / Empfängerkreis (optional)', post.visibility, section);
  visibility.placeholder = 'Leer lassen: bestehende Plattform-Einstellung verwenden';
  const media = el('div', '', section); media.className = 'media';
  post.media.forEach((file, index) => { const a = el('a', '', media); a.href = `/__social/media?file=${encodeURIComponent(file)}`; a.download = `${platform}-${index + 1}.jpg`; const img = el('img', '', a); img.src = a.href; img.alt = `${names[platform]} · Medium ${index + 1} herunterladen`; });
  const actions = el('div', '', section); actions.className = 'actions';
  const save = el('button', 'Änderungen speichern', actions);
  const approve = el('button', 'Diesen Stand freigeben', actions);
  const copy = el('button', 'Freigegebenen Text kopieren', actions);
  const open = el('a', 'Plattform öffnen', actions); open.className = 'button button--secondary'; open.href = platform === 'facebook' ? facebookAccounts.find(account => account.url === post.account)?.url ?? destinations.facebook : destinations[platform]; open.target = '_blank'; open.rel = 'noreferrer';
  const receipt = field('Nach Veröffentlichung: Beitragslink oder Status-Bestätigung', '', section);
  const record = el('button', 'Veröffentlichung dokumentieren', section);
  const controls = [approve, copy, record];
  approve.disabled = Boolean(post.publication || post.approval);
  copy.disabled = record.disabled = !post.approval || Boolean(post.publication);
  open.hidden = !post.approval || Boolean(post.publication);
  save.disabled = Boolean(post.publication);
  [text, account, visibility].forEach(input => { input.disabled = Boolean(post.publication); input.addEventListener('input', () => { controls.forEach(button => button.disabled = true); open.hidden = true; }); });
  async function change(action, extra = {}) {
    draft = await request(endpoint(), { action, platform, revision: draft.revision, ...extra });
    section.replaceWith(renderPost(platform, draft.posts[platform]));
  }
  save.onclick = () => run(() => change('save', { text: text.value, account: account.value, visibility: visibility.value }));
  approve.onclick = () => run(() => change('approve'));
  copy.onclick = () => run(() => navigator.clipboard.writeText(post.text));
  record.onclick = () => run(() => change('record', { receipt: receipt.value }));
  return section;
}
function setupThrowback(info) {
  const panel = $('cards');
  panel.replaceChildren();
  $('format').hidden = selection.phase !== 'after';
  $('layout').value = 'photos';
  $('layout').onchange = () => {
    panel.hidden = $('layout').value !== 'throwback';
    $('gallery').hidden = !panel.hidden;
    updateGenerate();
  };
  $('layout').dispatchEvent(new Event('change'));
  if ($('format').hidden || draft) return;
  el('p', 'Instagram verwendet den Beitragstext und die Hashtags direkt. Die drei Bilder werden auch für Facebook und WhatsApp verwendet.', panel);
  const fields = ['Auftakt', 'Ticket oder Foto', 'Atmosphäre', 'Konzertmoment', 'Abschluss'].map((name, i) => {
    const group = el('fieldset', '', panel);
    el('legend', `0${i + 1} / 05 · ${name}`, group);
    const row = el('div', '', group);
    row.className = 'row';
    const title = field('Titel', i === 0 ? info.title : '', row);
    const subtitle = field('Untertitel', '', row);
    const footer = field('Fußzeile', '', row);
    if (i === 0) field('Anlass unter der Jahreszahl', '', group).id = 'occasion';
    if (i > 0 && i < 4) {
      const select = el('select', '', el('label', 'Galeriebild', group));
      el('option', 'Bitte auswählen', select).value = '';
      for (const file of info.images) el('option', file, select).value = file;
    }
    if (i === 4) {
      for (const label of ['Überschrift', 'Einleitung', 'Hauptzeile 1', 'Hauptzeile 2', 'Schlusszeile 1', 'Schlusszeile 2']) {
        field(label, '', group).className = 'closing';
      }
    }
    return { title, subtitle, footer };
  });
  return () => ({
    cards: fields.map(({ title, subtitle, footer }) => ({ title: title.value, subtitle: subtitle.value, footer: footer.value })),
    occasion: $('occasion').value,
    closing: [...panel.querySelectorAll('.closing')].map(input => input.value),
  });
}
function selectedPhotos() {
  return [...$('images').querySelectorAll('input:checked')].map(input => input.value);
}

function updateGenerate() {
  const count = selectedPhotos().length;
  const recap = !$('recap-selection').hidden && !$('gallery').hidden;
  $('generate').disabled = busy || !selection || (recap && (!count || count > 10));
  $('recap-to-story').disabled = !count || count > 10;
  $('recap-clear').disabled = !count;
  $('recap-count').textContent = count + ' von maximal 10 Bildern ausgewählt.' +
    (count > 10 ? ' Bitte reduziere die Auswahl.' : '');
}

let readThrowback;
const params = new URLSearchParams(location.search);
async function showImages(info, requested) {
  const { date, phase } = requested;
  const guided = date === params.get('date') && phase === params.get('phase');
  const hint = $('preparation');
  hint.textContent = phase === 'before' ? 'Wähle passende Motive für die Ankündigung.' : 'Für einen Rückblick bitte eigene Eindrücke und passende Fotos auswählen.';
  const captions = new Map();
  const imported = new Set();
  if (guided && phase === 'after') {
    try {
      const names = JSON.parse(localStorage.getItem('mysteryland:recap:' + date) || '[]');
      if (Array.isArray(names)) {
        for (const name of names) if (info.images.includes(name)) imported.add(name);
      }
    } catch {
      // Storage is optional. The gallery remains available for manual selection.
    }
  }
  if (guided && !info.draft) {
    const gallery = await request('/__media-import/gallery?date=' + encodeURIComponent(date));
    if (gallery.changed) throw new Error('Galerie geändert. Bitte im Bildimport erneut prüfen.');
    for (const item of gallery.items) captions.set(item.filename, item.alt || '');
    for (const name of imported) if (!captions.has(name)) imported.delete(name);
    hint.textContent = 'Prüfe die Bildauswahl und den öffentlichen Eventlink. ';
    if (phase === 'after') {
      hint.textContent = imported.size
        ? 'Fotos aus dem letzten Import sind vorausgewählt. Prüfe die Auswahl und ergänze deine Eindrücke. '
        : 'Keine neuen Fotos aus dem letzten Import in diesem Browser gefunden. Wähle die Bilder für den Rückblick selbst aus. ';
    }
    const url = `https://mysteryland.biz/events/${date.slice(0, 4)}/${date}/`;
    const link = el('a', url, hint);
    link.href = url;
    link.target = '_blank';
    link.rel = 'noreferrer';
  }
  $('images').replaceChildren();
  $('recap-selection').hidden = phase !== 'after' || !!info.draft;
  $('recap-reset').hidden = !imported.size;
  $('images').onchange = updateGenerate;
  function setSelection(restore) {
    for (const input of $('images').querySelectorAll('input')) {
      input.checked = restore && imported.has(input.value);
    }
    updateGenerate();
  }
  $('recap-reset').onclick = () => setSelection(true);
  $('recap-clear').onclick = () => setSelection(false);
  for (const name of info.images) {
    const label = el('label', '', $('images'));
    const check = el('input', '', label);
    check.type = 'checkbox';
    check.value = name;
    const caption = captions.get(name);
    check.checked = phase === 'after' ? imported.has(name)
      : info.selected.length ? info.selected.some(id => name.includes(id))
      : /^(Plakat|Poster)\b/i.test(caption || '');
    if (caption !== undefined) {
      const image = el('img', '', label);
      image.loading = 'lazy';
      image.alt = '';
      image.src = '/__media-import/image?' + new URLSearchParams({ existing: date.replaceAll('-', '/') + '/' + name });
    }
    el('span', caption ? caption + ' · ' + name : name, label);
    if (imported.has(name)) el('small', 'Letzter Import', label).className = 'state';
  }
  if (!info.images.length) el('p', 'Noch keine Galeriebilder vorhanden. Zuerst über event:media importieren.', $('images'));
}

function setupStory(info, { date, phase }) {
  const panel = $('story');
  const list = $('story-cards');
  const status = $('story-state');
  panel.hidden = !info.images.length && !info.story;
  panel.open = params.get('story') === '1';
  const outdated = !('story' in info) || !info.changedSources;
  $('story-restart').hidden = !outdated;
  let saved = info.story;
  const changedSources = info.changedSources ?? {};
  const confirmed = {};
  let edited = false;
  const editable = card => ({ ...card, hashtags: card.hashtags.join(' ') });
  const cards = saved?.cards.map(editable) || [];
  const blank = image => ({ image, text: '', hashtags: '' });
  const newCard = () => {
    const unused = name => !cards.some(card => card.image === name);
    if (phase === 'after') return blank(selectedPhotos().find(unused) || '');
    return blank(info.images.find(unused) || info.images[0]);
  };
  const transfer = $('recap-to-story');
  transfer.hidden = !!saved || outdated;
  transfer.onclick = () => {
    const images = selectedPhotos();
    if (transfer.hidden || !images.length || images.length > 10) return;
    cards.splice(0, cards.length, ...images.map(blank));
    changed();
    draw();
    panel.open = true;
    panel.scrollIntoView({ block: 'start' });
  };
  if (!cards.length && info.images.length) cards.push(newCard());

  function preview(photo, card, index) {
    photo.hidden = !card.image;
    const compare = changedSources[card.image] && !confirmed[card.image];
    const savedIndex = compare ? saved?.cards.findIndex(old => old.image === card.image) : index;
    const file = !edited || compare ? saved?.media?.[savedIndex] : undefined;
    const link = photo.nextElementSibling;
    link.hidden = !file || edited;
    if (file) {
      photo.src = link.href = '/__social/media?file=' + encodeURIComponent(file);
      link.download = date + '-' + phase + '-story-' + String(index + 1).padStart(2, '0') + '.jpg';
    } else if (card.image) {
      photo.src = '/__media-import/image?' + new URLSearchParams({ existing: date.replaceAll('-', '/') + '/' + card.image });
    }
  }
  function changed() {
    // A transfer must never replace a saved story or work in progress.
    transfer.hidden = true;
    if (!edited && saved?.media) {
      edited = true;
      list.querySelectorAll('[data-story-preview]').forEach((photo, i) => preview(photo, cards[i], i));
    }
    status.textContent = 'Ungespeichert · Speichern erzeugt die Vorschau mit Text und Hashtags.';
  }
  function draw() {
    list.replaceChildren();
    $('story-add').disabled = cards.length >= 10 || !info.images.length;
    $('story-save').disabled = outdated || !cards.length || !info.images.length
      || cards.some(card => changedSources[card.image] && !confirmed[card.image]);
    cards.forEach((card, i) => {
      const row = el('fieldset', '', list);
      el('legend', 'Bild ' + (i + 1), row);
      const body = el('div', '', row);
      body.className = 'story-body';
      const visual = el('div', '', body);
      const photo = el('img', '', visual);
      photo.dataset.storyPreview = '';
      photo.alt = 'Story-Motiv ' + (i + 1);
      el('a', 'JPEG herunterladen', visual);
      preview(photo, card, i);
      const fields = el('div', '', body);
      const select = el('select', '', el('label', 'Motiv', fields));
      if (phase === 'after') el('option', 'Konzertfoto auswählen', select).value = '';
      for (const name of info.images) el('option', name, select).value = name;
      select.value = card.image;
      select.onchange = () => {
        card.image = select.value;
        changed();
        draw();
      };
      if (changedSources[card.image] && !confirmed[card.image]) {
        el('p', 'Dieses Motiv wurde ersetzt oder ist noch nicht geprüft. Vergleiche die aktuelle Galerie mit der gespeicherten Story.', fields);
        const current = el('img', '', fields);
        current.alt = 'Aktuelles Galeriebild ' + (i + 1);
        current.width = 160;
        const accept = el('button', 'Aktuelles Motiv übernehmen', fields);
        accept.disabled = true;
        current.onload = () => { accept.disabled = false; };
        current.src = '/__media-import/image?' + new URLSearchParams({ existing: date.replaceAll('-', '/') + '/' + card.image });
        accept.onclick = () => {
          confirmed[card.image] = changedSources[card.image];
          changed();
          draw();
        };
      }
      const text = field('Story-Text', card.text, fields);
      text.maxLength = 120;
      text.oninput = () => { card.text = text.value; changed(); };
      const tags = field('Hashtags (bis zu fünf, mit Leerzeichen trennen)', card.hashtags, fields);
      tags.oninput = () => { card.hashtags = tags.value; changed(); };
      const actions = el('div', '', fields);
      actions.className = 'actions';
      function action(title, disabled, target) {
        const button = el('button', title, actions);
        button.classList.add('button--secondary');
        button.disabled = disabled;
        button.onclick = () => {
          changed();
          cards.splice(i, 1);
          if (target !== undefined) cards.splice(target, 0, card);
          draw();
          list.children[target ?? Math.min(i, cards.length - 1)]?.querySelector('input')?.focus();
        };
      }
      action('Nach oben', i === 0, i - 1);
      action('Nach unten', i === cards.length - 1, i + 1);
      action('Entfernen', cards.length === 1);
    });
  }
  $('story-add').onclick = () => {
    changed();
    cards.push(newCard());
    draw();
    list.lastElementChild.querySelector('input').focus();
  };
  $('story-save').onclick = () => run(async () => {
    status.textContent = 'JPEGs werden erzeugt …';
    try {
      saved = await request(endpoint(), {
        action: 'story', revision: saved?.revision, confirmed,
        cards: cards.map(card => ({ ...card, hashtags: card.hashtags.split(/[,\s]+/u).filter(Boolean) })),
      });
      edited = false;
      for (const name of Object.keys(confirmed)) {
        delete confirmed[name];
        delete changedSources[name];
      }
      cards.splice(0, cards.length, ...saved.cards.map(editable));
      draw();
      transfer.hidden = true;
      status.textContent = 'Lokal gespeichert · Vorschau prüfen und JPEGs in Reihenfolge herunterladen.';
    } catch (error) {
      status.textContent = error.message;
      throw error;
    }
  });
  draw();
  status.textContent = saved ? 'Lokal gespeicherte Story · 1080 × 1920'
    : phase === 'after' && !info.draft
      ? 'Wähle die Motive einzeln oder übernimm unten die Bildauswahl des Rückblicks für eine neue Story.'
      : 'Die Vorschau mit Text erscheint nach dem Speichern.';
}

async function load() {
  const requested = { date: $('event').value, phase: $('phase').value };
  $('story').hidden = true;
  selection = null;
  draft = null;
  $('generator').hidden = true;
  $('posts').replaceChildren();
  const info = await request(endpoint(requested));
  await showImages(info, requested);
  selection = requested;
  setupStory(info, requested);
  draft = info.draft;
  readThrowback = setupThrowback(info);
  $('lead').value = info.lead;
  $('tags').value = info.hashtags.join(', ');
  render();
}
$('load').onclick = () => run(load);
for (const id of ['event', 'phase']) $(id).onchange = () => run(load);
$('generate').onclick = () => run(async () => {
  const throwback = $('layout').value === 'throwback' ? readThrowback() : undefined;
  const images = throwback ? [...document.querySelectorAll('#cards select')].map(input => input.value) : selectedPhotos();
  draft = await request(endpoint(), { action: 'generate', throwback, images, lead: $('lead').value, hashtags: $('tags').value.split(',').map(s => s.trim()).filter(Boolean) }); render();
});
run(async () => {
  const events = await request('/__social/events');
  for (const event of events) {
    const option = el('option', `${event.date} · ${event.title}`, $('event'));
    option.value = event.date;
    option.selected = event.date === params.get('date');
  }
  if (params.has('phase')) $('phase').value = params.get('phase');
  if (params.has('date') && $('event').value !== params.get('date')) {
    $('event').selectedIndex = -1;
    throw new Error('Das angeforderte Event ist nicht verfügbar. Bitte Event auswählen.');
  }
  if (!$('phase').value) throw new Error('Bitte eine gültige Phase auswählen.');
  if (events.length) await load();
});
