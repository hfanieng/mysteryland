import { readExportImage } from '../lib/image-export.ts';
import { renderStoryCard, storyCards, type Story } from './story.ts';
import type { Throwback } from './throwback.ts';
import { galleryDirectory, galleryFiles } from '../lib/event-files.ts';
import { isEventDate } from '../../src/lib/event-date.ts';
import { listMdxFiles } from '../lib/frontmatter.ts';
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { readEvent, createSocialPack } from '../event/social.ts';
import { createPost, updatePost, type Post, type PostAction } from './post.ts';

export class DraftConflict extends Error {}

export const platforms = ['facebook', 'instagram', 'whatsapp'] as const;
interface Draft {
  date: string;
  phase: string;
  url: string;
  revision: string;
  throwback?: Throwback;
  posts: Record<string, Post>;
}
type GenerateInput = { throwback?: Throwback; lead: string; images: string[]; hashtags?: string[] };
type Mutation = PostAction & { revision: string; platform?: typeof platforms[number] };
export function validateKey(date: string, phase: string) {
  if (!isEventDate(date) || !['before', 'after'].includes(phase)) throw new Error('Event oder Phase ungültig.');
}

export function createWorkspace(root: string, renderPack = createSocialPack) {
  const eventsRoot = path.join(root, 'src/content/docs/events');
  const galleryRoot = path.join(root, 'src/content/gallery');
  const local = path.join(root, '.social');
  function file(date: string, phase: string) {
    validateKey(date, phase);
    return path.join(local, date, `${phase}.json`);
  }
  function read(date: string, phase: string): Draft | null {
    const target = file(date, phase);
    return fs.existsSync(target) ? JSON.parse(fs.readFileSync(target, 'utf8')) : null;
  }
  function write(draft: Draft, create = false) {
    return writeFile(file(draft.date, draft.phase), draft, create);
  }
  function writeFile<T extends { revision: string }>(target: string, draft: T, create: boolean) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const temporary = `${target}.${draft.revision}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(draft, null, 2), { flag: 'wx' });
    try {
      if (create) fs.linkSync(temporary, target);
      else fs.renameSync(temporary, target);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw existingDraft();
      throw error;
    } finally {
      // Once linked, a cleanup failure must never trigger deletion of the published media.
      try { fs.rmSync(temporary, { force: true }); }
      catch (error) { console.warn('Temporäre Entwurfsdatei konnte nicht entfernt werden.', error); }
    }
    return draft;
  }
  function mediaPath(media: string) {
    const absolute = path.resolve(local, media);
    if (!absolute.startsWith(`${local}${path.sep}`) || !absolute.endsWith('.jpg')) throw new Error('Ungültiges Medium.');
    return absolute;
  }
  function mediaDigest(media: string) {
    return createHash('sha256').update(fs.readFileSync(mediaPath(media))).digest('hex');
  }
  function list() {
    return listMdxFiles(eventsRoot).map(file => path.basename(file, '.mdx')).filter(isEventDate).map(date => {
      const { data } = readEvent(date, eventsRoot);
      return { date, title: data.displayTitle || data.title };
    }).sort((a, b) => b.date.localeCompare(a.date));
  }
  function galleryImages(date: string) {
    return galleryFiles(galleryDirectory(galleryRoot, date));
  }
  function reserve(target: string) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    // Keep the file: the open transaction owns the lock, even across workspace instances.
    const reservation = new DatabaseSync(target + '.sqlite', { timeout: 0 });
    try {
      reservation.exec('BEGIN IMMEDIATE');
    } catch (error) {
      reservation.close();
      if (error instanceof Error && 'errcode' in error && error.errcode === 5 /* SQLITE_BUSY */) {
        throw new DraftConflict('Der Entwurf für dieses Event und diese Phase wird gerade erzeugt.');
      }
      throw error;
    }
    return reservation;
  }
  function storyFile(date: string, phase: string) {
    validateKey(date, phase);
    return path.join(local, date, 'story-' + phase + '.json');
  }
  function readStory(date: string, phase: string): Story | null {
    const target = storyFile(date, phase);
    return fs.existsSync(target) ? JSON.parse(fs.readFileSync(target, 'utf8')) : null;
  }
  function sourceHash(bytes: Buffer) {
    return createHash('sha256').update(bytes).digest('hex');
  }
  async function saveStory(date: string, phase: string, input: {
    revision?: string; cards: unknown; confirmed?: Record<string, string>;
  }) {
    const target = storyFile(date, phase);
    readEvent(date, eventsRoot);
    const cards = storyCards(input.cards, galleryImages(date));
    const revision = randomUUID();
    const directory = path.join(local, 'packs', revision, date, 'instagram-story');
    const lock = reserve(target);
    try {
      const previous = readStory(date, phase);
      if (previous?.revision !== input.revision) throw new DraftConflict('Story wurde geändert. Bitte neu laden.');
      const media: string[] = [];
      const sources: Record<string, string> = {};
      fs.mkdirSync(directory, { recursive: true });
      for (const [i, card] of cards.entries()) {
        const output = path.join(directory, String(i + 1).padStart(2, '0') + '.jpg');
        // Hash and render the same bytes. A filename can be reused by an import.
        const source = await readExportImage(path.join(galleryDirectory(galleryRoot, date), card.image));
        const digest = sourceHash(source.image);
        if (previous?.cards.some(old => old.image === card.image)
          && previous.sources?.[card.image] !== digest && input.confirmed?.[card.image] !== digest) {
          throw new DraftConflict('Bild ' + (i + 1) + ' · Motiv geändert oder ungeprüft. Bitte neu laden und das aktuelle Motiv bestätigen.');
        }
        sources[card.image] = digest;
        await renderStoryCard(source, output, card, i + 1);
        media.push(path.relative(local, output));
      }
      return writeFile(target, { revision, cards, media, sources }, !input.revision);
    } catch (error) {
      fs.rmSync(path.join(local, 'packs', revision), { recursive: true, force: true });
      throw error;
    } finally { lock.close(); }
  }
  function detail(date: string, phase: string) {
    validateKey(date, phase);
    const { data } = readEvent(date, eventsRoot);
    const images = galleryImages(date);
    // Retrospectives must receive their own copy and media selection.
    const social = phase === 'before' ? data.social ?? {} : {};
    const story = readStory(date, phase);
    const changedSources: Record<string, string> = {};
    for (const { image } of story?.cards ?? []) {
      if (!images.includes(image)) continue;
      const digest = sourceHash(fs.readFileSync(path.join(galleryDirectory(galleryRoot, date), image)));
      if (story?.sources?.[image] !== digest) changedSources[image] = digest;
    }
    return { story, changedSources, title: data.displayTitle || data.title, images, lead: social.lead || '', hashtags: social.hashtags || [], selected: social.images || [], draft: read(date, phase) };
  }
  function existingDraft() {
    return new DraftConflict('Entwurf existiert bereits. Bearbeite ihn oder wähle die andere Phase.');
  }
  async function generate(date: string, phase: string, input: GenerateInput) {
    const target = file(date, phase);
    if (typeof input.lead !== 'string' || !input.lead.trim()) throw new Error('Bitte einen eigenen Beitragstext eingeben.');
    const images = galleryImages(date);
    if (!Array.isArray(input.images) || !input.images.length || input.images.some(name => !images.includes(name))) throw new Error('Bitte vorhandene Galeriebilder auswählen.');
    const outboxRoot = path.join(local, 'packs', randomUUID());
    const reservation = reserve(target);
    try {
      if (fs.existsSync(target)) throw existingDraft();
      const result = await renderPack(date, {
        eventsRoot, galleryRoot, outboxRoot, phase, throwback: input.throwback,
        social: { enabled: true, lead: input.lead.trim(), hashtags: input.hashtags || [], images: input.images },
      });
      const posts = Object.fromEntries(platforms.map(platform => {
        const text = result.text[platform === 'whatsapp' ? 'whatsappStatus' : platform];
        const media = result.outputs.filter(output => output.platform === platform).map(output => path.relative(local, output.target));
        return [platform, createPost(text, media)];
      }));
      return write({ date, phase, url: result.url, revision: randomUUID(), ...(input.throwback && { throwback: input.throwback }), posts }, true);
    } catch (error) {
      fs.rmSync(outboxRoot, { recursive: true, force: true });
      throw error;
    } finally {
      reservation.close();
    }
  }
  function mutate(date: string, phase: string, input: Mutation) {
    const draft = read(date, phase);
    if (!draft || draft.revision !== input.revision) throw new DraftConflict('Entwurf wurde geändert. Bitte neu laden.');
    if (input.action === 'archive') {
      const archive = path.join(local, date, 'history');
      fs.mkdirSync(archive, { recursive: true });
      fs.renameSync(file(date, phase), path.join(archive, `${phase}-${draft.revision}.json`));
      return null;
    }
    if (!input.platform || !platforms.includes(input.platform)) throw new Error('Plattform ungültig.');
    draft.posts[input.platform] = updatePost(draft.posts[input.platform], input, mediaDigest);
    draft.revision = randomUUID();
    return write(draft);
  }
  return { list, detail, generate, mutate, mediaPath, read, saveStory };
}
