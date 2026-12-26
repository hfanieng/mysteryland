import type { Story } from '../social/story.ts';
import type { Post } from '../social/post.ts';
import type { WebsiteStatus } from './website-release.ts';

const section = document.querySelector<HTMLElement>('#website')!;
const verify = section.querySelector<HTMLButtonElement>('#website-verify')!;
const deploy = section.querySelector<HTMLButtonElement>('#website-deploy')!;
const run = section.querySelector<HTMLAnchorElement>('#website-run')!;
const live = section.querySelector<HTMLAnchorElement>('#website-live')!;
const confirm = section.querySelector<HTMLButtonElement>('#website-confirm')!;
const localStatus = section.querySelector('#website-local-status')!;
const remoteStatus = section.querySelector('#website-remote-status')!;
const liveStatus = section.querySelector('#website-live-status')!;
const error = section.querySelector('#website-error')!;
const localLabels: Record<string, string> = {
  none: 'Noch keine Prüfung über den Bildimport.',
  running: 'Prüfung läuft … Details stehen im Terminal des Dev-Servers.',
  stale: 'Dateien haben sich geändert. Bitte erneut prüfen.',
  passed: 'Lokale Prüfung bestanden.',
  failed: 'Prüfung fehlgeschlagen. Details stehen im Terminal des Dev-Servers.',
};
const remoteLabels = {
  unavailable: 'Status nicht verfügbar. GitHub-Zugang prüfen und erneut versuchen.',
  pending: 'Der letzte main-Lauf ist noch nicht abgeschlossen.',
  failed: 'Der letzte main-Lauf hat kein erfolgreiches Deployment bestätigt.',
  different: 'Deployment erfolgreich, aber Eventdatei oder Bilder weichen vom lokalen Stand ab.',
  matching: 'Deployment erfolgreich. Eventdatei und Bilder stimmen mit dem lokalen Stand überein.',
};

let date = '';
let key: string | undefined;
let confirmed = false;
let generation = 0;
let timer: number | undefined;

const phases = [
  { id: 'announcement', phase: 'before', title: 'Ankündigung', hint: 'Prüfe Plakat, Eventlink und Text vor dem Erzeugen der Entwürfe.' },
  { id: 'recap', phase: 'after', title: 'Rückblick', hint: 'Prüfe die Fotos des letzten Imports und ergänze deine Eindrücke vom Konzert.' },
].map(step => ({
  ...step,
  section: document.getElementById(step.id)!,
  summary: document.getElementById(step.id + '-status')!,
  channels: document.getElementById(step.id + '-channels')!,
  workspace: document.querySelector<HTMLAnchorElement>('#' + step.id + '-link')!,
}));
const recapStory = document.querySelector<HTMLAnchorElement>('#recap-story-link')!;
const storyStatus = document.querySelector<HTMLElement>('#recap-story-status')!;
let socialRequest = 0;

function resetStory() {
  storyStatus.hidden = recapStory.hidden = true;
  recapStory.removeAttribute('href');
}

function showSocial() {
  if (!confirmed) return;
  resetStory();
  const request = ++socialRequest;
  for (const step of phases) void showPhase(step, request);
}

async function showPhase({ phase, title, hint, summary, channels, workspace }: typeof phases[number], request: number) {
  const query = new URLSearchParams({ date, phase });
  summary.textContent = 'Gespeicherten Stand laden …';
  channels.replaceChildren();
  workspace.hidden = true;
  try {
    const response = await fetch('/__social/draft?' + query);
    if (!response.ok) throw new Error();
    const { draft, story, images } = await response.json() as {
      draft: { posts: Record<string, Post> } | null;
      story?: Story | null;
      images?: string[];
    };
    if (request !== socialRequest) return;
    summary.textContent = draft
      ? title + ' fortsetzen. Texte, Freigaben und Belege bleiben erhalten.'
      : hint + ' Die Werkstatt veröffentlicht nichts automatisch.';
    for (const [platform, label] of Object.entries({ instagram: 'Instagram', facebook: 'Facebook', whatsapp: 'WhatsApp-Status' })) {
      const post = draft?.posts[platform];
      const row = document.createElement('li');
      const state = post?.publication ? 'Veröffentlicht' : post?.approval ? 'Freigegeben' : post ? 'Entwurf' : 'Noch kein Entwurf';
      row.textContent = label + ' · ' + state;
      channels.append(row);
    }
    workspace.href = '/__social/?' + query;
    workspace.hidden = false;
    if (phase === 'after' && (story || images?.length)) {
      storyStatus.textContent = story
        ? 'Instagram-Story · Lokal gespeichert · ' + story.cards.length + ' von 10 Bildern'
        : 'Instagram-Story · Noch kein Entwurf. Wähle Konzertfotos und beschrifte jedes Bild einzeln.';
      query.set('story', '1');
      recapStory.href = '/__social/?' + query;
      storyStatus.hidden = recapStory.hidden = false;
    }
  } catch {
    if (request === socialRequest) summary.textContent = 'Social-Stand nicht verfügbar. Bitte Deployment erneut abrufen.';
  }
}

window.addEventListener('focus', showSocial);

function resetRemote() {
  ++socialRequest;
  resetStory();
  for (const { section, workspace, channels, summary, title } of phases) {
    section.hidden = !date;
    workspace.hidden = true;
    workspace.removeAttribute('href');
    channels.replaceChildren();
    summary.textContent = title + ' erst nach Bestätigung der Live-Galerie verfügbar.';
  }
  key = undefined;
  confirmed = false;
  run.hidden = true;
  live.hidden = true;
  confirm.disabled = true;
  remoteStatus.textContent = 'Noch nicht abgefragt.';
  liveStatus.textContent = 'Offen. Lokale Prüfung und passendes Deployment erforderlich.';
}

async function update(action: 'status' | 'verify' | 'deployment' | 'confirm') {
  const request = ++generation;
  window.clearTimeout(timer);
  verify.disabled = deploy.disabled = confirm.disabled = true;
  error.textContent = '';
  const token = key;
  resetRemote();
  if (action === 'deployment' || action === 'confirm') remoteStatus.textContent = 'GitHub Actions wird geprüft …';
  try {
    const response = await fetch('/__media-import/website?' + new URLSearchParams({ date, action }), {
      method: action === 'verify' || action === 'confirm' ? 'POST' : 'GET',
      headers: action === 'confirm' && token ? { 'X-Live-Review': token } : {},
    });
    const data: WebsiteStatus & { error?: string } = await response.json();
    if (generation !== request) return;
    if (!response.ok) throw new Error(response.status === 404
      ? 'Für die Website-Prüfung bitte den Dev-Server neu starten.' : data.error);
    const { check, remote, confirmedAt, imageCount } = data;
    localStatus.textContent = localLabels[check.status] + ('at' in check && check.at
      ? ' · ' + new Date(check.at).toLocaleString('de-DE') : '');
    if (check.status === 'running') {
      timer = window.setTimeout(() => update('status'), 3000);
      return;
    }
    verify.disabled = deploy.disabled = false;
    if (!remote) return;
    remoteStatus.textContent = remoteLabels[remote.status];
    if (remote.url) {
      run.href = remote.url;
      run.textContent = 'GitHub Actions · ' + remote.sha?.slice(0, 8) + ' ↗';
      run.hidden = false;
    }
    key = data.key;
    live.hidden = remote.status !== 'matching';
    confirmed = !!confirmedAt;
    if (confirmedAt) {
      void showSocial();
      liveStatus.textContent = 'Manuell bestätigt am ' + new Date(confirmedAt).toLocaleString('de-DE');
    } else if (key) {
      liveStatus.textContent = 'Öffne die öffentliche Galerie. Prüfe alle ' + imageCount + ' Bilder und ihre Reihenfolge.';
    }
  } catch (reason) {
    if (generation !== request) return;
    resetRemote();
    localStatus.textContent = 'Aktueller Stand nicht geprüft.';
    error.textContent = reason instanceof Error ? reason.message : String(reason);
    deploy.disabled = false;
  }
}

export function showWebsite(eventDate: string, title: string) {
  ++generation;
  window.clearTimeout(timer);
  date = eventDate;
  section.hidden = !date;
  resetRemote();
  if (!date) return;
  section.querySelector('#website-event')!.textContent = title;
  live.href = `https://mysteryland.biz/events/${date.slice(0, 4)}/${date}/#galerie`;
  localStatus.textContent = 'Prüfstand wird geladen …';
  void update('status');
}

verify.addEventListener('click', () => update('verify'));
deploy.addEventListener('click', () => update('deployment'));
live.addEventListener('click', () => {
  if (key && !confirmed) {
    confirm.disabled = false;
  }
});
confirm.addEventListener('click', () => {
  if (key && !confirmed) void update('confirm');
});
