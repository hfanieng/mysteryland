import { renderThrowback, validateThrowback, type Throwback } from '../social/throwback.ts';
import { eventFilePath, galleryDirectory, galleryFiles } from '../lib/event-files.ts';
import { isEventDate } from '../../src/lib/event-date.ts';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { replaceExportDirectory } from '../lib/export-directory.ts';
import sharp from 'sharp';
import { readFrontmatter } from '../lib/frontmatter.ts';
import { socialImageFormats } from './social-image-formats.ts';
import { readExportImage, writeJpeg } from '../lib/image-export.ts';

const SITE_URL = (process.env.SITE_URL || 'https://mysteryland.biz').replace(/\/$/, '');
const EVENTS_ROOT = process.env.EVENTS_ROOT || './src/content/docs/events';
const GALLERY_ROOT = process.env.GALLERY_ROOT || './src/content/gallery';
const OUTBOX_ROOT = process.env.SOCIAL_OUTBOX || './social-outbox';

interface ChannelSettings {
  lead?: string;
  hashtags?: string[];
  images?: string[];
}

type Platform = (typeof socialImageFormats)[number]['platform'];
type SocialSettings = ChannelSettings & Partial<Record<Platform, ChannelSettings>> & { enabled?: boolean };
interface SocialEvent {
  social?: SocialSettings;
  title?: string;
  displayTitle?: string;
  pubDate?: string;
  canonicalUrl?: string;
  artist?: string | string[];
  tour?: string;
  status?: string;
}

interface PackOptions {
  eventsRoot?: string;
  galleryRoot?: string;
  outboxRoot?: string;
  data?: SocialEvent;
  social?: SocialSettings;
  phase?: string;
  throwback?: Throwback;
}

export function readEvent(eventDate: string, eventsRoot = EVENTS_ROOT) {
  const filePath = eventFilePath(eventsRoot, eventDate);
  if (!fs.existsSync(filePath)) throw new Error(`Event not found: ${filePath}`);
  const frontmatter = readFrontmatter(filePath);
  if (!frontmatter) throw new Error(`Frontmatter missing: ${filePath}`);
  return { filePath, data: frontmatter.data };
}

function cleanHashtag(value: unknown) {
  return String(value).replace(/^#/, '').replace(/[^\p{L}\p{N}_]/gu, '');
}

function hashtagText(values: unknown) {
  return (Array.isArray(values) ? values : [])
    .map(cleanHashtag)
    .filter(Boolean)
    .map((tag) => `#${tag}`)
    .join(' ');
}

function platformSocial(social: SocialSettings, platform: Platform) {
  return {
    lead: social?.[platform]?.lead ?? social?.lead,
    hashtags: social?.[platform]?.hashtags ?? social?.hashtags ?? [],
    images: social?.[platform]?.images ?? social?.images ?? [],
  };
}

export function validateInstagramConfig(config: ChannelSettings) {
  if (!config.lead || !Array.isArray(config.images) || config.images.length === 0) {
    throw new Error('social.instagram.lead and social.instagram.images are required');
  }
  if (config.images.length > 10) {
    throw new Error('social.instagram.images supports at most 10 images');
  }
  if (!Array.isArray(config.hashtags)) {
    throw new Error('social.instagram.hashtags must be an array');
  }
  if (config.hashtags.length > 5) {
    throw new Error('social.instagram.hashtags supports at most 5 hashtags');
  }
}

function eventUrl(data: SocialEvent) {
  const canonical = data.canonicalUrl || `/events/${String(data.pubDate).slice(0, 4)}/${String(data.pubDate).slice(0, 10)}/`;
  return new URL(canonical, `${SITE_URL}/`).href;
}

function findSourceImage(eventDate: string, imageId: string, galleryRoot = GALLERY_ROOT) {
  const directory = galleryDirectory(galleryRoot, eventDate);
  const files = galleryFiles(directory);
  const match = files.includes(imageId) ? imageId : files.find(name => name.includes(imageId));
  if (!match) throw new Error(`Social image "${imageId}" not found in ${directory}`);
  return path.join(directory, match);
}

async function renderImage(source: string, target: string, { width, height }: { width: number; height: number }) {
  const { image, xmp } = await readExportImage(source);
  const background = await sharp(image)
    .rotate()
    .resize(width, height, { fit: 'cover' })
    .blur(24)
    .modulate({ brightness: 0.55 })
    .jpeg({ quality: 82 })
    .toBuffer();
  const foreground = await sharp(image)
    .rotate()
    .resize(width, height, { fit: 'inside', withoutEnlargement: false })
    .jpeg({ quality: 90 })
    .toBuffer();
  const output = sharp(background).composite([{ input: foreground, gravity: 'center' }]);
  await writeJpeg(output, target, xmp, { quality: 88, mozjpeg: true });
}

export function copyText(data: SocialEvent, url: string, phase?: string) {
  const social = data.social ?? {};
  const facebook = platformSocial(social, 'facebook');
  const instagram = platformSocial(social, 'instagram');
  const artist = Array.isArray(data.artist) ? data.artist.join(', ') : data.artist;
  const facebookHashtags = hashtagText(facebook.hashtags);
  const instagramHashtags = hashtagText(instagram.hashtags);
  const heading = `${artist} – ${data.tour || data.displayTitle || data.title}`;
  const announcement = phase ? phase === 'before' : data.status === 'scheduled';
  const facebookCta = announcement
    ? 'Alle Infos zum kommenden Konzert auf Mysteryland:'
    : 'Den vollständigen Konzertbericht mit Galerie, Videos und Setlist gibt es auf Mysteryland:';
  const instagramCta = announcement
    ? 'Alle Infos zum kommenden Konzert findet ihr auf mysteryland.biz.'
    : 'Den vollständigen Konzertbericht mit Galerie, Videos und Setlist findet ihr auf mysteryland.biz.';
  const messageCta = announcement ? 'Alle Konzertinfos:' : 'Konzertbericht, Bilder, Videos und Setlist:';
  return {
    facebook: `${heading}\n\n${facebook.lead}\n\n${facebookCta}\n${url}\n\n${facebookHashtags}`,
    instagram: `${heading} 🤘\n\n${instagram.lead}\n\n${instagramCta}\n\n${instagramHashtags}`,
    whatsappStatus: `${heading}\n\n${social.lead}\n\n${url}`,
    whatsappMessage: `${heading}\n\n${social.lead}\n\n${messageCta}\n${url}`,
  };
}

export async function createSocialPack(eventDate: string, options: PackOptions = {}) {
  if (!isEventDate(eventDate)) throw new Error('eventDate must use YYYY-MM-DD');
  const event = readEvent(eventDate, options.eventsRoot);
  const filePath = event.filePath;
  const baseData: SocialEvent = options.data ?? event.data;
  const data = { ...baseData, social: options.social ?? baseData.social };
  if (!data.social || data.social.enabled === false) throw new Error(`Social publishing is not enabled in ${filePath}`);
  if (!data.social.lead || !Array.isArray(data.social.images) || data.social.images.length === 0) throw new Error(`social.lead and social.images are required in ${filePath}`);
  const social = data.social;
  const instagram = platformSocial(social, 'instagram');
  validateInstagramConfig(instagram);
  if (options.throwback !== undefined) validateThrowback(options.throwback, instagram.images, options.phase);

  const targetRoot = path.join(options.outboxRoot ?? OUTBOX_ROOT, eventDate);
  return replaceExportDirectory(targetRoot, async staged => {
    const outputs = [];

    for (const { platform, width, height } of socialImageFormats) {
      const directory = path.join(staged, platform);
      fs.mkdirSync(directory, { recursive: true });
      const platformImages = platformSocial(social, platform).images;
      const template = platform === 'instagram' ? options.throwback : undefined;
      const photos = platformImages.map(id => findSourceImage(eventDate, id, options.galleryRoot));
      const sources = template ? [null, ...photos, null] : photos;
      for (const [index, source] of sources.entries()) {
        const filename = `${String(index + 1).padStart(2, '0')}.jpg`;
        const target = path.join(targetRoot, platform, filename);
        const stagedFile = path.join(directory, filename);
        if (template) await renderThrowback(template, index, eventDate, source, stagedFile);
        else if (source) await renderImage(source, stagedFile, { width, height });
        outputs.push({ platform, source: source ?? filePath, target, width, height });
      }
    }

    const url = eventUrl(data);
    const text = copyText(data, url, options.phase);
    if (options.throwback) text.instagram = [instagram.lead, hashtagText(instagram.hashtags)].filter(Boolean).join('\n\n');
    fs.writeFileSync(path.join(staged, 'facebook', 'post.txt'), `${text.facebook}\n`);
    fs.writeFileSync(path.join(staged, 'instagram', 'caption.txt'), `${text.instagram}\n`);
    fs.writeFileSync(path.join(staged, 'whatsapp', 'status.txt'), `${text.whatsappStatus}\n`);
    fs.writeFileSync(path.join(staged, 'whatsapp', 'message.txt'), `${text.whatsappMessage}\n`);
    fs.writeFileSync(path.join(staged, 'manifest.json'), `${JSON.stringify({ eventDate, source: filePath, url, generatedAt: new Date().toISOString(), outputs }, null, 2)}\n`);
    return { targetRoot, outputs, text, url };
  });
}

const isCli = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isCli) {
  const eventDate = process.argv[2] || '';
  try {
    const result = await createSocialPack(eventDate);
    console.log(`Created ${result.outputs.length} social image(s) in ${result.targetRoot}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
