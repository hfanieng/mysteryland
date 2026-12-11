import fs from 'node:fs';
import path from 'node:path';
import { isEventDate } from '../../src/lib/event-date.ts';

export function eventFilePath(root: string, date: string) {
  if (!isEventDate(date)) throw new Error('Invalid event date');
  return path.join(root, date.slice(0, 4), `${date}.mdx`);
}

export function galleryDirectory(root: string, date: string) {
  if (!isEventDate(date)) throw new Error('Invalid event date');
  return path.join(root, ...date.split('-'));
}

export const imagePattern = /\.(?:jpe?g|png|webp)$/i;

export function galleryFiles(directory: string) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true })
    .filter(entry => entry.isFile() && imagePattern.test(entry.name))
    .map(entry => entry.name)
    .sort();
}
