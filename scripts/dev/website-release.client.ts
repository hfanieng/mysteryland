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

function resetRemote() {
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
