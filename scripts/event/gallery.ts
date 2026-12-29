// Synchronizes images already imported for an event into its existing MDX gallery.
import { eventFilePath, imagePattern, galleryDirectory, galleryFiles } from '../lib/event-files.ts';
import { isEventDate } from '../../src/lib/event-date.ts';
import fs from 'node:fs';
import ts from 'typescript';
import { createHash } from 'node:crypto';
import { readGalleryMetadata } from '../../src/lib/photo-credit.ts';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFrontmatter } from '../lib/frontmatter.ts';
import { readEventRevision } from '../lib/write-event-revision.ts';
import { ensureDateArg, loadEnv } from '../lib/core.ts';

loadEnv();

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

function galleryItem(variable: string, filename: string, title: string, motif?: string) {
  if (motif) return `        { src: ${variable}, alt: '${motif} · ${escapeSingleQuoted(title)}', title: '${motif}' },`;

  const time = imageTime(filename);
  const label = time || 'Konzertfoto';
  const alt = time ? `${title} live um ${time} Uhr` : `${title} live`;
  return `        { src: ${variable}, alt: '${escapeSingleQuoted(alt)}', title: '${label}' },`;
}

// Parse just the array, never evaluate MDX. Keep the original text of each object,
// including nested caption parts, quoted punctuation and the file's line endings.
function galleryEntries(body: string, eventFile: string) {
  const entries = new Map<string, string>();
  if (!body.trim()) return entries;
  const source = ts.createSourceFile('gallery.js', '[' + body + ']', ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const statement = source.statements[0];
  const invalid = () => new Error('Cannot safely synchronize gallery entry in ' + eventFile);
  if (source.statements.length !== 1 || !ts.isExpressionStatement(statement)
    || !ts.isArrayLiteralExpression(statement.expression)) throw invalid();
  let end = 1;
  for (const element of statement.expression.elements) {
    if (!ts.isObjectLiteralExpression(element)) throw invalid();
    const prefix = source.text.slice(end, element.getStart(source));
    const text = element.getText(source);
    const variable = text.match(/^\{\s*src:\s*([A-Za-z_$][\w$]*)(?=\s*[,}])/)?.[1];
    if (!variable || entries.has(variable) || !text.endsWith('}')
      || !(entries.size ? /^\s*,\s*$/ : /^\s*$/).test(prefix)) throw invalid();
    entries.set(variable, (prefix.match(/[ \t]*$/)?.[0] ?? '') + text + ',');
    end = element.end;
  }
  if (!/^\s*,?\s*\]$/.test(source.text.slice(end))) throw invalid();
  return entries;
}

export function syncEventGallery(eventDate: string, options: { galleryRoot?: string; eventsRoot?: string; write?: boolean; expectedRevision?: string } = {}) {
  if (!isEventDate(eventDate)) {
    throw new Error('eventDate must use YYYY-MM-DD');
  }

  const galleryRoot = options.galleryRoot || process.env.GALLERY_ROOT || './src/content/gallery';
  const eventsRoot = options.eventsRoot || process.env.EVENTS_ROOT || './src/content/docs/events';
  const galleryDir = galleryDirectory(galleryRoot, eventDate);
  const eventFile = eventFilePath(eventsRoot, eventDate);

  if (!fs.existsSync(galleryDir)) throw new Error('Bitte zuerst im Bildimport den Galerieordner anlegen.');
  if (!fs.existsSync(eventFile)) throw new Error(`Event MDX not found: ${eventFile}`);

  const imageFiles = galleryFiles(galleryDir);
  if (!imageFiles.length) throw new Error('Der Galerieordner ist leer. Importiere zuerst Bilder aus der Inbox.');

  const { original, save } = readEventRevision(eventFile);
  const newline = original.includes('\r\n') ? '\r\n' : '\n';
  const firstGallery = !/<Gallery\b/.test(original);
  const component = "import Gallery from '@components/Gallery.astro';";
  const headings = [...original.matchAll(/^## Galerie[ \t]*\r?$/gm)];
  const needsImport = firstGallery && !/^import Gallery\b/m.test(original);
  let source = original;
  if (firstGallery) {
    if (needsImport) {
      source = original.replace(/^import EventFacts .+$/m, line => line + newline + component);
      if (source === original) throw new Error('EventFacts-Import fehlt.');
    }
    if (headings.length > 1) throw new Error('Mehrere Galerieüberschriften gefunden. Bitte die Eventseite prüfen.');
    const placeholder = ['<Gallery', '    images={[', '    ]}', '/>'].join(newline);
    if (headings.length) {
      source = source.replace(/^(## Galerie[ \t]*)(?:\r?\n|$)(?:[ \t]*\r?\n)*/m, (_, heading) =>
        [heading, '', placeholder, '', ''].join(newline));
    } else {
      if (!/^<EventFacts\s*\/>\r?$/m.test(source)) throw new Error('EventFacts-Block fehlt.');
      const section = ['## Galerie', '', placeholder, '', ''].join(newline);
      const heading = source.search(/^## /m);
      source = heading < 0 ? source + newline + newline + section : source.slice(0, heading) + section + source.slice(heading);
    }
  }
  const block = source.match(/(<Gallery\s+images=\{\[\r?\n)([\s\S]*?)(^[ \t]*\]\}\s*\/>)/m);
  if (!block || block.index === undefined) throw new Error(`Gallery block not found: ${eventFile}`);
  const [gallery, opening, body, closing] = block;

  const directory = `../../../gallery/${eventDate.replaceAll('-', '/')}/`;
  const variableByFilename = new Map<string, string>();
  const usedNames = new Set<string>();
  let insertAt: number | undefined;
  const imports = /^import[ \t]+([A-Za-z_$][\w$]*)[ \t]+from[ \t]+(['"])(.*?)\2[^\r\n]*\r?\n/gm;
  for (const match of source.slice(0, block.index).matchAll(imports)) {
    const [line, variable, , source] = match;
    usedNames.add(variable);
    const eventImage = source.startsWith(directory) && imagePattern.test(source);
    if (variable === 'Gallery' || eventImage) insertAt = match.index + line.length;
    if (eventImage) variableByFilename.set(source.slice(directory.length), variable);
  }

  const existingItems = galleryEntries(body, eventFile);

  const data = parseFrontmatter(original, eventFile)?.data;
  const title = data?.displayTitle || data?.title || 'Konzert';
  const additions: string[] = [];
  const newImports: string[] = [];
  const hash = createHash('sha256').update(original);
  const items = imageFiles.map(filename => {
    const bytes = fs.readFileSync(path.join(galleryDir, filename));
    const metadata = readGalleryMetadata(bytes);
    hash.update(JSON.stringify([filename, bytes.length])).update(bytes);
    const imported = variableByFilename.get(filename);
    const variable = imported ?? nextImportName(filename, usedNames);
    const existing = imported ? existingItems.get(variable) : undefined;
    if (imported) existingItems.delete(imported);
    if (!imported) {
      additions.push(filename);
      newImports.push(`import ${variable} from '${directory}${escapeSingleQuoted(filename)}';`);
    }
    const line = existing ?? galleryItem(variable, filename, title, metadata?.motif);
    const alt = line.match(/\balt:\s*(['"])((?:\\.|(?!\1).)*)\1/)?.[2]?.replace(/\\(['"\\])/g, '$1');
    return { filename, line, alt, credit: metadata?.credit, added: !existing };
  });
  const itemLines = items.map(item => item.line);
  if (existingItems.size) {
    throw new Error(`Unmatched gallery entries in ${eventFile}: ${[...existingItems.keys()].join(', ')}`);
  }

  const after = opening + itemLines.join(newline) + newline + closing;
  let updated = source.replace(gallery, () => after);
  if (newImports.length) {
    if (insertAt === undefined) {
      throw new Error(`Gallery import location not found: ${eventFile}`);
    }
    updated = updated.slice(0, insertAt) + newImports.join(newline) + newline + updated.slice(insertAt);
  }

  const revision = hash.update(updated).digest('hex');
  if (options.expectedRevision !== undefined && options.expectedRevision !== revision) {
    throw new Error('Event oder Bilder wurden geändert. Bitte die Vorschau erneut prüfen.');
  }
  const changed = updated !== original;
  if (changed && options.write !== false) save(updated);
  return { additions, changed, eventFile, imageCount: imageFiles.length, revision, items,
    newImports: needsImport ? [component, ...newImports] : newImports,
    before: firstGallery ? '' : gallery,
    after: firstGallery && !headings.length ? '## Galerie' + newline + newline + after : after };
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
