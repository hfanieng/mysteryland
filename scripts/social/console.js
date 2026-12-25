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
  for (const id of ['event', 'phase', 'load', 'generate']) $(id).disabled = true;
  $('notice').textContent = 'Wird verarbeitet …';
  try { await action(); $('notice').textContent = 'Bereit. Bitte Beiträge und Medien sorgfältig prüfen.'; }
  catch (error) { $('notice').textContent = error.message; }
  finally {
    busy = false;
    for (const id of ['event', 'phase', 'load']) $(id).disabled = false;
    $('generate').disabled = !selection;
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
let readThrowback;
const params = new URLSearchParams(location.search);
async function showImages(info, requested) {
  const { date, phase } = requested;
  const guided = !info.draft && phase === 'before' && date === params.get('date') && params.get('phase') === 'before';
  const hint = $('preparation');
  hint.textContent = phase === 'before' ? 'Wähle passende Motive für die Ankündigung.' : 'Für einen Rückblick bitte eigene Eindrücke und passende Fotos auswählen.';
  const captions = new Map();
  if (guided) {
    const gallery = await request('/__media-import/gallery?date=' + encodeURIComponent(date));
    if (gallery.changed) throw new Error('Galerie geändert. Bitte im Bildimport erneut prüfen.');
    for (const item of gallery.items) captions.set(item.filename, item.alt || '');
    hint.textContent = 'Prüfe die Bildauswahl und den öffentlichen Eventlink. ';
    const url = `https://mysteryland.biz/events/${date.slice(0, 4)}/${date}/`;
    const link = el('a', url, hint);
    link.href = url;
    link.target = '_blank';
    link.rel = 'noreferrer';
  }
  $('images').replaceChildren();
  for (const name of info.images) {
    const label = el('label', '', $('images'));
    const check = el('input', '', label);
    check.type = 'checkbox';
    check.value = name;
    const caption = captions.get(name);
    check.checked = info.selected.length ? info.selected.some(id => name.includes(id)) : /^(Plakat|Poster)\b/i.test(caption || '');
    if (caption !== undefined) {
      const image = el('img', '', label);
      image.loading = 'lazy';
      image.alt = '';
      image.src = '/__media-import/image?' + new URLSearchParams({ existing: date.replaceAll('-', '/') + '/' + name });
    }
    el('span', caption ? caption + ' · ' + name : name, label);
  }
  if (!info.images.length) el('p', 'Noch keine Galeriebilder vorhanden. Zuerst über event:media importieren.', $('images'));
}

async function load() {
  const requested = { date: $('event').value, phase: $('phase').value };
  selection = null;
  draft = null;
  $('generator').hidden = true;
  $('posts').replaceChildren();
  const info = await request(endpoint(requested));
  await showImages(info, requested);
  selection = requested;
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
  const images = [...document.querySelectorAll(throwback ? '#cards select' : '#images input:checked')].map(input => input.value);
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
