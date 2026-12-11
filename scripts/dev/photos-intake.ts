import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

export interface PhotosItem {
  filename: string;
  title?: string;
  description?: string;
  keywords: string[];
  date?: string;
  location?: number[];
}

// Run inside macOS Automation. Only return metadata for the matching item.
const lookup = String.raw`
function run(args) {
  const name = args[0];
  const photos = Application('Photos');
  const derivative = name.match(/^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})_\d+_\d+_[a-z]+\.\w+$/i);
  let item;
  if (derivative) {
    const candidate = photos.mediaItems.byId(derivative[1].toUpperCase() + '/L0/001');
    if (candidate.exists()) item = candidate;
  }
  if (!item && photos.running()) {
    const selection = photos.selection();
    const matches = selection.length === 1 && selection[0].filename() === name;
    if (matches) item = selection[0];
    else if (/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.\w+$/i.test(name)) {
      const hits = photos.search({for:name.split('.')[0]}).filter(i => i.filename() === name);
      if (hits.length === 1) item = hits[0];
    }
  }
  if (!item) return 'null';
  const date = item.date();
  const pad = n => String(n).padStart(2, '0');
  const local = date && date.getFullYear() + ':' + pad(date.getMonth()+1) + ':' + pad(date.getDate()) +
    ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds());
  return JSON.stringify({ filename:item.filename(), title:item.name(), description:item.description(),
    keywords:item.keywords() || [], date:local, location:item.location() });
}`;

export async function lookupPhotosItem(name: string): Promise<{item?: PhotosItem; notice?: string}> {
  if (process.platform !== 'darwin') return {};
  try {
    const { stdout } = await promisify(execFile)('/usr/bin/osascript', ['-l','JavaScript','-e',lookup,'--',name], {timeout:15000});
    return {item:JSON.parse(stdout) ?? undefined};
  } catch {
    return {notice:'Fotos-Daten nicht erreichbar. Bitte den macOS-Automationszugriff auf Fotos prüfen.'};
  }
}
