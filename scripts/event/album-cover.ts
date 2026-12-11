import fs from 'node:fs';
import path from 'node:path';

export function isAsin(value: string) {
  return /^[A-Z0-9]{10}$/.test(value);
}

export function findDuplicateCover(coversRoot: string, asin: string, coverBuffer: Buffer) {
  if (!fs.existsSync(coversRoot)) return '';

  return fs.readdirSync(coversRoot)
    .filter((name) => /\.(?:jpe?g|png|webp)$/i.test(name))
    .filter((name) => path.parse(name).name.toUpperCase() !== asin.toUpperCase())
    .find((name) => fs.readFileSync(path.join(coversRoot, name)).equals(coverBuffer)) || '';
}
