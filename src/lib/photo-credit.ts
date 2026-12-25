import { readFile } from 'node:fs/promises';
import ExifReader from 'exifreader';

const owner = 'Heiko Fanieng';

export interface PhotoCredit {
  creator: string;
  copyright?: string;
}

export function isEventPhotoPath(file?: string) {
  return Boolean(file && /(?:^|\/)content\/gallery\/\d{4}\/\d{2}\/\d{2}\/[^/]+\.(?:jpe?g|png|webp)$/i.test(file.replaceAll('\\', '/')));
}

export function eventPhotoFile(source: unknown): string | undefined {
  if (!source || typeof source !== 'object' || !('fsPath' in source)) return;
  const file = source.fsPath;
  if (typeof file === 'string' && isEventPhotoPath(file)) return file;
}

export function ownPhotoCredit(keywords: string[], creators: string[], notices: string[]): PhotoCredit | undefined {
  const tags = keywords.map(value => value.trim().toLowerCase());
  if (!tags.includes('foto') || tags.some(tag => ['ticket', 'plakat', 'flyer', 'running order'].includes(tag))) return;
  const isOwner = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase() === owner.toLowerCase();
  if (creators.some(value => !isOwner(value))) return;

  const ownedNotice = notices.find(value => /\bHeiko\s+Fanieng\b/i.test(value)
    || (/\bmysteryland\.biz\b/i.test(value) && /\bfanieng\.com\b/i.test(value)));
  if (!creators.length && !ownedNotice) return;
  return { creator: owner, copyright: ownedNotice ?? notices[0] };
}

type DescribedTag = { description: string };

function descriptions(...tags: (DescribedTag | DescribedTag[] | undefined)[]) {
  return tags.flat().flatMap(tag => {
    const description = tag?.description?.trim();
    return description ? [description] : [];
  });
}

export function readPhotoCredit(bytes: Uint8Array): PhotoCredit | undefined {
  return readGalleryMetadata(bytes)?.credit;
}

export function readGalleryMetadata(bytes: Uint8Array) {
  try {
    const { exif, iptc, xmp } = ExifReader.load(bytes, {
      expanded: true,
      includeTags: {
        exif: ['Artist', 'Copyright', 'DateTimeOriginal'],
        iptc: ['By-line', 'Copyright Notice', 'Keywords'],
        xmp: ['creator', 'rights', 'subject', 'DateTimeOriginal'],
      },
    });
    const subject = xmp?.subject?.value;
    const keywords = Array.isArray(subject)
      ? descriptions(subject)
      : descriptions(xmp?.subject);
    const creator = xmp?.creator?.value;
    const creators = Array.isArray(creator)
      ? descriptions(creator)
      : descriptions(xmp?.creator);
    const tags = [...keywords, ...descriptions(iptc?.Keywords)];
    const credit = ownPhotoCredit(
      tags,
      [...creators, ...descriptions(iptc?.['By-line'], exif?.Artist)],
      descriptions(xmp?.rights, iptc?.['Copyright Notice'], exif?.Copyright),
    );
    const capturedAt = exif?.DateTimeOriginal?.description ?? xmp?.DateTimeOriginal?.description;
    const motif = ['Plakat', 'Einladung', 'Flyer', 'Running Order', 'Ticket'].find(kind =>
      tags.some(tag => tag.toLowerCase() === kind.toLowerCase()));
    return { tags, credit, capturedAt, motif };
  } catch (error) {
    if (error instanceof ExifReader.errors.MetadataMissingError
      || error instanceof ExifReader.errors.UnsupportedFormatError) return;
    throw error;
  }
}

export async function readPhotoCreditFile(file: string) {
  return readPhotoCredit(await readFile(file));
}

export function photoCreditXmp({ creator, copyright }: PhotoCredit) {
  const xml = (value: string) => value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const rights = copyright
    ? `<dc:rights><rdf:Alt><rdf:li xml:lang="x-default">${xml(copyright)}</rdf:li></rdf:Alt></dc:rights>`
    : '';
  return `<x:xmpmeta xmlns:x="adobe:ns:meta/">
  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">
      <dc:creator><rdf:Seq><rdf:li>${xml(creator)}</rdf:li></rdf:Seq></dc:creator>
      ${rights}
    </rdf:Description>
  </rdf:RDF>
</x:xmpmeta>`;
}
