// Synchronizes images already imported for an event into its existing MDX gallery.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readEventRevision } from '../lib/write-event-revision.ts';
import { ensureDateArg, loadEnv } from '../lib/core.ts';

loadEnv();

const IMAGE_PATTERN = /\.(?:jpe?g|png|webp)$/i;

function escapeSingleQuoted(value: unknown) {
  return String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function imageTime(filename: string) {
  const match = filename.match(/_(\d{2})-(\d{2})-(\d{2})\.[^.]+$/);
  return match ? `${match[1]}:${match[2]}` : '';
}

function importBase(filename: string) {
  const match = filename.match(/_(\d{2})-(\d{2})-(\d{2})\.[^.]+$/);
  return match ? `img${match[1]}${match[2]}${match[3]}` : 'img';
}

function nextImportName(filename: string, usedNames: Set<string>) {
  const base = importBase(filename);
  let name = base;
  let counter = 2;
  while (usedNames.has(name)) {
    name = `${base}_${counter}`;
    counter += 1;
  }
  usedNames.add(name);
  return name;
}

function displayTitle(content: string) {
  return content.match(/^displayTitle:\s*["']?(.+?)["']?\s*$/m)?.[1]
    || content.match(/^title:\s*["']?(.+?)["']?\s*$/m)?.[1]
    || 'Konzert';
}

function galleryItem(variable: string, filename: string, title: string) {
  const time = imageTime(filename);
  const label = time || 'Konzertfoto';
  const alt = time ? `${title} live um ${time} Uhr` : `${title} live`;
  return `        { src: ${variable}, alt: '${escapeSingleQuoted(alt)}', title: '${label}' },`;
}

export function syncEventGallery(eventDate: string, options: { galleryRoot?: string; eventsRoot?: string; write?: boolean } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) {
    throw new Error('eventDate must use YYYY-MM-DD');
  }

  const galleryRoot = options.galleryRoot || process.env.GALLERY_ROOT || './src/content/gallery';
  const eventsRoot = options.eventsRoot || process.env.EVENTS_ROOT || './src/content/docs/events';
  const [year, month, day] = eventDate.split('-');
  const galleryDir = path.join(galleryRoot, year, month, day);
  const eventFile = path.join(eventsRoot, year, `${eventDate}.mdx`);

  if (!fs.existsSync(galleryDir)) throw new Error(`Gallery directory not found: ${galleryDir}`);
  if (!fs.existsSync(eventFile)) throw new Error(`Event MDX not found: ${eventFile}`);

  const imageFiles = fs.readdirSync(galleryDir).filter((name) => IMAGE_PATTERN.test(name)).sort();
  if (!imageFiles.length) throw new Error(`No images found in ${galleryDir}`);

  const { original, save } = readEventRevision(eventFile);
  const newline = original.includes('\r\n') ? '\r\n' : '\n';
  const block = original.match(/(<Gallery\s+images=\{\[\r?\n)([\s\S]*?)(^[ \t]*\]\}\s*\/>)/m);
  if (!block || block.index === undefined) throw new Error(`Gallery block not found: ${eventFile}`);
  const [gallery, opening, body, closing] = block;

  const directory = `../../../gallery/${year}/${month}/${day}/`;
  const variableByFilename = new Map<string, string>();
  const usedNames = new Set<string>();
  let insertAt: number | undefined;
  const imports = /^import[ \t]+([A-Za-z_$][\w$]*)[ \t]+from[ \t]+(['"])(.*?)\2[^\r\n]*\r?\n/gm;
  for (const match of original.slice(0, block.index).matchAll(imports)) {
    const [line, variable, , source] = match;
    usedNames.add(variable);
    const eventImage = source.startsWith(directory) && IMAGE_PATTERN.test(source);
    if (variable === 'Gallery' || eventImage) insertAt = match.index + line.length;
    if (eventImage) variableByFilename.set(source.slice(directory.length), variable);
  }

  const existingItems = new Map<string, string>();
  for (const line of body.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const item = line.match(/^\s*\{\s*src:\s*([A-Za-z_$][\w$]*)(?=\s*[,}]).*\},?\s*$/);
    if (!item || existingItems.has(item[1])) {
      throw new Error(`Cannot safely synchronize gallery entry in ${eventFile}: ${line.trim()}`);
    }
    existingItems.set(item[1], line.trimEnd().endsWith(',') ? line : line + ',');
  }

  const title = displayTitle(original);
  const additions: string[] = [];
  const newImports: string[] = [];
  const itemLines = imageFiles.map(filename => {
    const imported = variableByFilename.get(filename);
    if (imported) {
      const existing = existingItems.get(imported);
      existingItems.delete(imported);
      return existing ?? galleryItem(imported, filename, title);
    }
    const variable = nextImportName(filename, usedNames);
    additions.push(filename);
    newImports.push(`import ${variable} from '${directory}${escapeSingleQuoted(filename)}';`);
    return galleryItem(variable, filename, title);
  });
  if (existingItems.size) {
    throw new Error(`Unmatched gallery entries in ${eventFile}: ${[...existingItems.keys()].join(', ')}`);
  }

  let updated = original.replace(gallery, () => opening + itemLines.join(newline) + newline + closing);
  if (newImports.length) {
    if (insertAt === undefined) {
      throw new Error(`Gallery import location not found: ${eventFile}`);
    }
    updated = updated.slice(0, insertAt) + newImports.join(newline) + newline + updated.slice(insertAt);
  }

  const changed = updated !== original;
  if (changed && options.write !== false) save(updated);
  return { additions, changed, eventFile, imageCount: imageFiles.length };
}

const isCli = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isCli) {
  const eventDate = process.argv[2] || '';
  ensureDateArg(eventDate, 'Usage: npm run event:gallery -- YYYY-MM-DD [--dry-run]');
  try {
    const dryRun = process.argv.includes('--dry-run');
    const result = syncEventGallery(eventDate, { write: !dryRun });
    console.log(`${dryRun ? 'Would synchronize' : 'Synchronized'} ${result.imageCount} image(s) in ${result.eventFile}`);
    console.log(result.additions.length
      ? `Added ${result.additions.length} image(s): ${result.additions.join(', ')}`
      : 'No missing gallery images found');
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
