import sharp from 'sharp';
import { readExportImage, writeJpeg } from '../lib/image-export.ts';

export interface Throwback {
  cards: { title: string; subtitle: string; footer: string }[];
  occasion: string;
  closing: string[];
}

function escapeText(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export function validateThrowback(input: Throwback, images: string[], phase?: string) {
  if (phase !== 'after' || images.length !== 3) throw new Error('Ein Throwback benötigt drei Bilder im Rückblick.');
  const valid = (s: unknown) => typeof s === 'string' && s.length <= 100 && !/[\x00-\x1f]/.test(s);
  if (!Array.isArray(input?.cards) || input.cards.length !== 5 ||
      !input.cards.every(c => c && valid(c.title) && c.title.trim() && valid(c.subtitle) && valid(c.footer)) ||
      !valid(input.occasion) || !Array.isArray(input.closing) || input.closing.length !== 6 ||
      !input.closing.every(valid) || !input.closing[0].trim()) {
    throw new Error('Bitte alle fünf Kartentitel und die Überschrift der Schlusskarte ausfüllen. Maximal 100 Zeichen je Zeile.');
  }
}

const red = '#ee5149', white = '#f9f7f2', gray = '#cbc8c5';

export async function renderThrowback(input: Throwback, index: number, date: string, source: string | null, target: string) {
  const { title, subtitle, footer } = input.cards[index];
  const lines: string[] = [];
  const checks: Promise<void>[] = [];
  function text(x: number, y: number, size: number, value: string, color = white, weight = 400, anchor = 'start', spacing = 0) {
    if (!value.trim()) return;
    const maxWidth = anchor === 'middle' ? 880 : anchor === 'end' ? 670 : 924;
    const style = `font-family="Arial" font-size="${size}" font-weight="${weight}" letter-spacing="${spacing}"`;
    const content = escapeText(value);
    // Measure with the same SVG renderer and local fonts as the export.
    const sample = `<svg width="1400" height="${size * 2}" xmlns="http://www.w3.org/2000/svg"><text x="10" y="${size}" ${style}>${content}</text></svg>`;
    checks.push(sharp(Buffer.from(sample)).trim().png().toBuffer({ resolveWithObject: true }).then(({ info }) => {
      if (info.width > maxWidth) throw new Error(`Karte ${index + 1} – bitte diese Zeile kürzen: ${value}`);
    }));
    lines.push(`<text x="${x}" y="${y}" ${style} fill="${color}" text-anchor="${anchor}">${content}</text>`);
  }
  text(141, 98, 35, 'MYSTERYLAND', white, 700, 'start', 3);
  text(1002, 95, 28, `0${index + 1} / 05`, gray, 400, 'end');
  text(78, 235, 40, date.split('-').reverse().join('.'), red, 700);
  text(74, 340, 90, title, white, 700);
  text(78, 406, 36, subtitle, gray);
  text(78, 1266, 28, 'mysteryland.biz', white, 700);
  text(1002, 1266, 26, footer, gray, 400, 'end');
  if (index === 0) {
    text(540, 895, 242, date.slice(0, 4), red, 700, 'middle');
    text(540, 989, 32, input.occasion.toUpperCase(), white, 400, 'middle', 3);
  }
  if (index === 4) {
    const [heading, intro, first, second, note, end] = input.closing;
    text(540, 636, 88, heading, red, 700, 'middle');
    text(540, 735, 36, intro, gray, 400, 'middle');
    text(540, 812, 54, first, white, 700, 'middle');
    text(540, 878, 54, second, white, 700, 'middle');
    text(540, 1002, 36, note, gray, 400, 'middle');
    text(540, 1053, 36, end, gray, 400, 'middle');
  }
  await Promise.all(checks);
  const svg = `<svg width="1080" height="1350" xmlns="http://www.w3.org/2000/svg">
    <rect width="1080" height="1350" fill="#161618"/>
    <path stroke="${red}" stroke-width="7" d="M78 85h43"/>
    <path stroke="#454547" stroke-width="2" d="M78 130H1002"/>
    <rect x="78" y="465" width="924" height="718" rx="10" stroke-width="2"
      fill="${source ? '#222226' : '#29191a'}" stroke="${source ? '#454547' : '#644040'}"/>
    ${lines.join('')}
  </svg>`;
  const output = sharp(Buffer.from(svg));
  const photo = source ? await readExportImage(source) : null;
  if (photo) {
    const { data, info } = await sharp(photo.image).rotate().resize(880, 674, { fit: 'inside' }).png().toBuffer({ resolveWithObject: true });
    output.composite([{ input: data, left: 540 - Math.floor(info.width / 2), top: 824 - Math.ceil(info.height / 2) }]);
  }
  await writeJpeg(output, target, photo?.xmp, { quality: 96, chromaSubsampling: '4:4:4' });
}
