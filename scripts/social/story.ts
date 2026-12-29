import sharp from 'sharp';
import { type readExportImage, writeJpeg } from '../lib/image-export.ts';

export interface StoryCard {
  image: string;
  text: string;
  hashtags: string[];
}

export interface Story {
  revision: string;
  cards: StoryCard[];
  media: string[];
  sources?: Record<string, string>;
}

export function storyCards(input: unknown, images: string[]): StoryCard[] {
  if (!Array.isArray(input) || !input.length || input.length > 10) throw new Error('Bitte 1 bis 10 Story-Bilder wählen.');
  return input.map((card, i) => {
    const prefix = 'Bild ' + (i + 1) + ' · ';
    if (!images.includes(card?.image)) throw new Error(prefix + 'Bitte ein vorhandenes Galeriebild wählen.');
    if (typeof card.text !== 'string' || !card.text.trim() || card.text.length > 120 || /[\x00-\x1f]/.test(card.text)) {
      throw new Error(prefix + 'Bitte einen kurzen, einzeiligen Text eingeben.');
    }
    if (!Array.isArray(card.hashtags) || card.hashtags.length > 5 || card.hashtags.some((tag: unknown) =>
      typeof tag !== 'string' || !/^#?[\p{L}\p{M}\p{N}_]{1,60}$/u.test(tag))) {
      throw new Error(prefix + 'Bis zu fünf Hashtags ohne Sonderzeichen eingeben.');
    }
    return { image: card.image, text: card.text.trim(), hashtags: card.hashtags.map((tag: string) => '#' + tag.replace(/^#/, '')) };
  });
}

// Keep the labels clear of both the motif and Instagram's profile and reply controls.
async function label(value: string, center: number, tag: boolean, number: number) {
  const escaped = value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const text = '<span foreground="' + (tag ? '#ffda7a' : '#ffffff') + '">' + escaped + '</span>';
  const type = sharp({ text: { text, font: tag ? 'Arial Bold 45' : 'Arial Bold 72', rgba: true } });
  const { data, info } = await type.resize({ width: 914, height: tag ? 52 : 86, fit: 'inside', withoutEnlargement: true })
    .png().toBuffer({ resolveWithObject: true });
  if (info.width === 914 && info.height < (tag ? 28 : 38)) {
    throw new Error('Bild ' + number + ' · Bitte ' + (tag ? 'Hashtags' : 'Text') + ' für gute Lesbarkeit kürzen.');
  }
  const width = info.width + 66, height = info.height + 42;
  const background = Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" rx="18" fill="#100e0e" opacity=".92"/></svg>`);
  const input = await sharp(background).composite([{ input: data }]).png().toBuffer();
  return { input, top: center - Math.floor(height / 2), left: 540 - Math.floor(width / 2) };
}

export async function renderStoryCard(source: Awaited<ReturnType<typeof readExportImage>>, target: string, card: StoryCard, number: number) {
  const { image, xmp } = source;
  const title = await label(card.text, 306, false, number);
  const tags = card.hashtags.length ? [await label(card.hashtags.join(' '), 1572, true, number)] : [];
  const photo = await sharp(image).rotate().resize(1000, 1060, { fit: 'inside' }).png().toBuffer({ resolveWithObject: true });
  const background = await sharp(image).rotate().resize(1080, 1920, { fit: 'cover' })
    .blur(32).modulate({ brightness: 0.43 }).png().toBuffer();
  const output = sharp(background).composite([
    { input: photo.data, left: Math.round((1080 - photo.info.width) / 2), top: Math.round(940 - photo.info.height / 2) },
    title, ...tags,
  ]);
  await writeJpeg(output, target, xmp, { quality: 96, chromaSubsampling: '4:4:4' });
}
