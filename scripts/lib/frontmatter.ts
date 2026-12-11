import fs from 'node:fs';
import path from 'node:path';
import { isNode, isSeq, parseDocument } from 'yaml';
import { isoDate, isEventDate } from '../../src/lib/event-date.ts';

export function listMdxFiles(root: string) {
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith('.mdx'))
    .map(entry => path.join(entry.parentPath, entry.name))
    .sort();
}

export function eventDateFromFile(file: string, pubDate: unknown) {
  const date = isoDate(pubDate);
  if (isEventDate(date)) return date;
  const filename = path.basename(file, '.mdx');
  return isEventDate(filename) ? filename : '';
}

export function readFrontmatter(filePath: string) {
  return parseFrontmatter(fs.readFileSync(filePath, 'utf8'), filePath);
}

export function parseFrontmatter(content: string, filePath: string) {
  const header = content.match(/^\uFEFF?---[ \t]*(\r?\n)/);
  if (!header) return null;
  const rest = content.slice(header[0].length);
  const closing = /^---[ \t]*(?:\r?\n|$)/m.exec(rest);
  if (!closing) return null;
  const raw = rest.slice(0, closing.index);
  const document = parseDocument(raw);
  if (document.errors.length) throw new Error(`${filePath}: ${document.errors[0].message}`);
  const body = rest.slice(closing.index + closing[0].length);
  return { data: document.toJS() ?? {}, document, raw, header: header[0], newline: header[1], closing: closing[0], body };
}

type Frontmatter = NonNullable<ReturnType<typeof parseFrontmatter>>;

export function serializeFrontmatter({ header, raw, closing, newline, body }: Frontmatter) {
  const separator = body && !closing.endsWith('\n') ? newline : '';
  return header + raw + closing + separator + body;
}

// Edit only the requested values. Serializing a whole YAML document
// would also reformat unrelated editorial lists, quoting and comments.
export function updateStringFields(frontmatter: Frontmatter, fields: Record<string, string | string[]>) {
  const { document, newline } = frontmatter;
  let { raw } = frontmatter;
  const edits: { start: number; end: number; text: string }[] = [];
  for (const [key, value] of Object.entries(fields)) {
    const node = document.get(key, true);
    const range = isNode(node) ? node.range : undefined;
    const quoted = Array.isArray(value) ? `[${value.map(item => JSON.stringify(item)).join(', ')}]` : JSON.stringify(value);
    if (!range) {
      edits.push({ start: raw.length, end: raw.length, text: `${key}: ${quoted}${newline}` });
      continue;
    }
    const [start, end] = range;
    const prefix = raw[start - 1] === ':' ? ' ' : '';
    const suffix = raw.slice(start, end).match(/\r?\n$/)?.[0] ?? (raw[end] === '#' ? ' ' : '');
    edits.push({ start, end, text: prefix + quoted + suffix });
  }
  for (const { start, end, text } of edits.sort((a, b) => b.start - a.start)) {
    raw = raw.slice(0, start) + text + raw.slice(end);
  }
  return serializeFrontmatter({ ...frontmatter, raw });
}

// Append in place so comments on existing list entries survive.
export function appendStringValue(frontmatter: Frontmatter, key: string, value: string) {
  const { document, raw, newline } = frontmatter;
  const node = document.get(key, true);
  const current = frontmatter.data[key];
  if (current === value || (Array.isArray(current) && current.includes(value))) {
    return serializeFrontmatter(frontmatter);
  }
  if (!isSeq(node) || !node.range || !node.items.length) {
    const next = current && !Array.isArray(current) ? [String(current), value] : value;
    return updateStringFields(frontmatter, { [key]: next });
  }

  const [start, end] = node.range;
  const quoted = JSON.stringify(value);
  let updated: string;
  if (node.flow) {
    const last = node.items.at(-1);
    if (!isNode(last) || !last.range) throw new Error(`Invalid list entry in ${key}`);
    const position = last.range[1];
    updated = raw.slice(0, position) + ', ' + quoted + raw.slice(position);
  } else {
    const indent = raw.slice(raw.lastIndexOf('\n', start) + 1, start);
    updated = raw.slice(0, end) + indent + '- ' + quoted + newline + raw.slice(end);
  }
  return serializeFrontmatter({ ...frontmatter, raw: updated });
}
