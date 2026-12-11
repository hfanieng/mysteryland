import { readFile } from 'node:fs/promises';
import sharp, { type JpegOptions, type Sharp } from 'sharp';
import { photoCreditXmp, readPhotoCredit } from '../../src/lib/photo-credit.ts';

export async function readExportImage(source: string) {
  const image = await readFile(source);
  const credit = readPhotoCredit(image);
  return { image, xmp: credit && photoCreditXmp(credit) };
}

export async function writeJpeg(output: Sharp, target: string, xmp: string | undefined, options: JpegOptions) {
  if (xmp) output.withXmp(xmp);
  await output.jpeg(options).toFile(target);
}

export async function writeFramedImage(
  { image, xmp }: Awaited<ReturnType<typeof readExportImage>>,
  target: string,
  { width, height, quality, padding = 0 }: { width: number; height: number; quality: number; padding?: number },
) {
  const resized = await sharp(image)
    .rotate()
    .resize(width - 2 * padding, height - 2 * padding, { fit: 'inside', withoutEnlargement: true })
    .toBuffer();
  const output = sharp({ create: { width, height, channels: 3, background: '#000000' } })
    .composite([{ input: resized, gravity: 'center' }]);
  await writeJpeg(output, target, xmp, { quality });
}
