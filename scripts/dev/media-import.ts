import { eventIssues } from '../lib/event-issues.ts';
import { matchEventIssues, type EventIssue } from '../lib/match-event-issues.ts';
import { inspectConflicts, applyResolutions } from './media-conflicts.ts';
import fs from 'node:fs';
import path from 'node:path';
import { isEventDate } from '../../src/lib/event-date.ts';
import { eventFilePath, galleryDirectory, galleryFiles } from '../lib/event-files.ts';
import { isLocalRequest, readBody } from './local-request.ts';
import type { Plugin } from 'vite';
import { importMedia, inboxImages, mediaImportPaths, planMediaImport, previewEventGalleries, type MediaImportEntry } from '../event/media.ts';
import { websiteRelease } from './website-release.ts';
import { syncEventGallery } from '../event/gallery.ts';
import { listMdxFiles, readFrontmatter } from '../lib/frontmatter.ts';

const prefix = '/__media-import';
const assets = new Map<string, [filename: string, type: string]>([
  [`${prefix}/page.css`, ['media-import.css', 'text/css']],
]);

export function existingGalleryImage(root: string, target: string) {
  const match = target.match(/^(\d{4}\/\d{2}\/\d{2})\/([^/\\]+)$/);
  if (!match) return;
  const date = match[1].replaceAll('/', '-');
  if (!isEventDate(date)) return;
  const directory = galleryDirectory(root, date);
  if (!galleryFiles(directory).includes(match[2])) return;
  const file = path.join(directory, match[2]);
  if (fs.realpathSync(file) === path.join(fs.realpathSync(root), target)) return file;
}

function displayEntry({ name, target, dateSource, reason }: MediaImportEntry) {
  return { name, target, dateSource, reason };
}

function ticketStartTime(entry: MediaImportEntry, eventsRoot: string) {
  if (entry.galleryImage?.kind !== 'ticket') return undefined;
  const { date, name, city, venue } = entry.event;
  if (!date || !name || !city || !venue) return undefined;
  const file = path.join(eventsRoot, date.slice(0, 4), `${date}.mdx`);
  if (!fs.existsSync(file)) return undefined;

  const data = readFrontmatter(file)?.data;
  const startTime = data?.startTime;
  if (typeof startTime !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(startTime)) return undefined;
  const matches = (left: unknown, right: string) =>
    typeof left === 'string' && left.trim().toLowerCase() === right.toLowerCase();
  const artists: unknown[] = Array.isArray(data.artist) ? data.artist : [];
  const names = [data.displayTitle, data.performingAs, ...artists];
  if (!matches(data.city, city) || !matches(data.venue, venue) || !names.some(value => matches(value, name))) return undefined;
  return startTime;
}

export function selectedMedia(plan: MediaImportEntry[], input: unknown) {
  if (!input || typeof input !== 'object' || !('date' in input) || !('names' in input)) return;
  const { date, names } = input;
  if (typeof date !== 'string' || !isEventDate(date) || !Array.isArray(names) || !names.length) return;
  const requested = new Set(names);
  const selected = plan.filter(entry =>
    requested.has(entry.name) && entry.event.date === date && !entry.reason);
  return selected.length === names.length ? selected : undefined;
}

function preview({ files: plan, revision, eventsRoot, galleryRoot }: ReturnType<typeof inspectConflicts>, issues: EventIssue[]) {
  return {
    revision,
    events: [...new Set([
      ...plan.map(entry => entry.event.date),
      ...listMdxFiles(eventsRoot).map(file => path.basename(file, '.mdx')),
    ])]
      .filter((date): date is string => !!date && isEventDate(date))
      .sort().reverse().map(date => {
        const file = eventFilePath(eventsRoot, date);
        const data = fs.existsSync(file) ? readFrontmatter(file)?.data : undefined;
        const title = data ? [data.displayTitle || data.title, data.city].filter(Boolean).join(' · ') : 'Ohne Eventseite';
        return { date, title, hasPage: !!data, missingDirectory: !!data && !fs.existsSync(galleryDirectory(galleryRoot, date)) };
      }),
    galleries: previewEventGalleries(plan),
    files: plan.map(entry => ({
      ...displayEntry(entry), followingDay: entry.followingDay, conflict: entry.conflict, metadata: entry.metadata, camera: entry.camera, event: entry.event,
      credit: entry.credit, issueMatches: matchEventIssues(entry.event, issues),
      isTicket: entry.galleryImage?.kind === 'ticket',
      isPhoto: entry.galleryImage?.kind === 'photo',
      startTime: ticketStartTime(entry, eventsRoot),
    })),
  };
}

export type MediaImportPreview = ReturnType<typeof preview> & {
  issuesUnavailable: boolean;
  overnight?: ReturnType<typeof mediaImportPaths>['overnight'];
};
export type MediaImportResult = { backup?: string; imported: ReturnType<typeof displayEntry>[]; skipped: ReturnType<typeof displayEntry>[] };

export default function mediaImportDevPlugin(): Plugin {
  return {
    name: 'mysteryland-local-media-import',
    apply: 'serve',
    configureServer(server) {
      const website = websiteRelease(server.config.root);
      server.middlewares.use(async (req, res, next) => {
        const requestPath = (req.url || '/').split('?')[0];
        if (requestPath !== prefix && !requestPath.startsWith(`${prefix}/`)) return next();

        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('X-Frame-Options', 'DENY');
        res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'");

        function json(value: unknown, status = 200) {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify(value));
        }

        if (!isLocalRequest(req)) return json({ error: 'Diese Seite ist nur lokal verfügbar.' }, 403);

        try {
          if (req.method === 'GET' && (requestPath === prefix || requestPath === prefix + '/')) {
            res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'");
            return next();
          }
          const asset = assets.get(requestPath);
          if (req.method === 'GET' && asset) {
            const [file, type] = asset;
            res.setHeader('Content-Type', `${type}; charset=utf-8`);
            return res.end(fs.readFileSync(new URL(file, import.meta.url)));
          }

          if (req.method === 'GET' && requestPath === `${prefix}/page.js`) {
            const script = await server.transformRequest('/scripts/dev/media-import.client.ts');
            if (!script) return json({ error: 'Das Skript für die Vorschau konnte nicht geladen werden.' }, 404);
            res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
            return res.end(script.code);
          }

          if (requestPath === `${prefix}/website`) {
            const params = new URL(req.url!, 'http://localhost').searchParams;
            const action = params.get('action') ?? 'status';
            const token = req.headers['x-live-review'];
            if (!((req.method === 'GET' && (action === 'status' || action === 'deployment'))
              || (req.method === 'POST' && (action === 'verify' || action === 'confirm')))) {
              return json({ error: 'Unbekannte Aktion.' }, 405);
            }
            try {
              return json(await website.status(params.get('date') ?? '', action, typeof token === 'string' ? token : undefined));
            } catch (error) {
              return json({ error: error instanceof Error ? error.message : 'Prüfung fehlgeschlagen.' }, 409);
            }
          }
          const paths = mediaImportPaths(server.config.root);
          const eventsRoot = path.resolve(server.config.root, process.env.EVENTS_ROOT || 'src/content/docs/events');
          if (req.method === 'POST' && requestPath === `${prefix}/gallery-directory`) {
            const date = new URL(req.url!, 'http://localhost').searchParams.get('date') ?? '';
            if (!isEventDate(date)) return json({ error: 'Ungültiges Eventdatum.' }, 400);
            if (!fs.lstatSync(eventFilePath(eventsRoot, date), { throwIfNoEntry: false })?.isFile()) {
              return json({ error: 'Eventseite nicht gefunden.' }, 404);
            }
            fs.mkdirSync(galleryDirectory(paths.galleryRoot, date), { recursive: true });
            return json({ date });
          }
          if (requestPath === `${prefix}/gallery` && (req.method === 'GET' || req.method === 'POST')) {
            const date = new URL(req.url!, 'http://localhost').searchParams.get('date') ?? '';
            if (!isEventDate(date)) return json({ error: 'Ungültiges Eventdatum.' }, 400);
            const write = req.method === 'POST';
            const token = req.headers['x-gallery-revision'];
            if (write && (typeof token !== 'string' || !token)) return json({ error: 'Vorschau fehlt.' }, 400);
            try {
              const { eventFile, ...gallery } = syncEventGallery(date, {
                galleryRoot: paths.galleryRoot, eventsRoot, write,
                expectedRevision: write ? String(token) : undefined,
              });
              return json({ ...gallery, eventFile: path.basename(eventFile) });
            } catch (error) {
              return json({ error: error instanceof Error ? error.message : 'Galerieabgleich fehlgeschlagen.' }, 409);
            }
          }
          if (requestPath === `${prefix}/preview` || requestPath === `${prefix}/import`) {
            const params = new URL(req.url!, 'http://localhost').searchParams;
            const date = params.get('overnight');
            const until = params.get('until') ?? '';
            if (date !== null) {
              if (!isEventDate(date) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(until)
                || !fs.lstatSync(eventFilePath(eventsRoot, date), { throwIfNoEntry: false })?.isFile()) {
                return json({ error: 'Ungültiges Event oder ungültige Endzeit für den Folgetag.' }, 400);
              }
              paths.overnight = { date, until };
            }
          }
          if (req.method === 'GET' && requestPath === `${prefix}/preview`) {
            const plan = planMediaImport(paths);
            const state = inspectConflicts(plan, paths.galleryRoot, eventsRoot);
            const issues = plan.length ? await eventIssues().catch(() => undefined) : [];
            return json({ ...preview(state, issues ?? []), overnight: paths.overnight, issuesUnavailable: !issues });
          }

          if (req.method === 'GET' && requestPath === `${prefix}/image`) {
            const name = new URL(req.url || '/', 'http://localhost').searchParams.get('name');
            const params = new URL(req.url || '/', 'http://localhost').searchParams;
            const target = params.get('existing');
            const file = target !== null
              ? existingGalleryImage(paths.galleryRoot, target)
              : inboxImages(paths.inboxDir).find(candidate => path.basename(candidate) === name);
            if (!file || !fs.lstatSync(file, { throwIfNoEntry: false })?.isFile()) return json({ error: 'Bild nicht gefunden.' }, 404);
            const extension = path.extname(file).slice(1).toLowerCase();
            const bytes = fs.readFileSync(file);
            res.setHeader('Content-Type', `image/${extension === 'jpg' ? 'jpeg' : extension}`);
            return res.end(bytes);
          }

          if (req.method === 'POST' && requestPath === `${prefix}/import`) {
            let input: unknown;
            try {
              input = JSON.parse((await readBody(req, 256 * 1024)).toString());
            } catch {
              return json({ error: 'Ungültige oder zu große Bildauswahl.' }, 400);
            }
            const plan = planMediaImport(paths);
            const state = inspectConflicts(plan, paths.galleryRoot, eventsRoot);
            if (paths.overnight && (!input || typeof input !== 'object' || !('date' in input) || input.date !== paths.overnight.date)) {
              return json({ error: 'Die Folgetag-Auswahl gehört zu einem anderen Event.' }, 400);
            }
            if (req.headers['x-import-revision'] !== state.revision) {
              return json({ error: 'Inbox oder Galerie hat sich geändert. Prüfe die aktualisierte Vorschau.' }, 409);
            }
            if (input && typeof input === 'object' && 'decisions' in input) {
              if (!('date' in input) || typeof input.date !== 'string' || !isEventDate(input.date)
                || !Array.isArray(input.decisions) || 'names' in input) return json({ error: 'Ungültige Auswahl.' }, 400);
              try {
                const { imported, backup } = applyResolutions(state, input.date, input.decisions,
                  path.join(server.config.root, '.backups', 'media-import'));
                return json({ imported: imported.map(displayEntry), skipped: [], backup });
              } catch (error) {
                return json({ error: error instanceof Error ? error.message : 'Konflikt nicht aufgelöst.' }, 409);
              }
            }
            const selected = selectedMedia(plan, input);
            if (!selected) return json({ error: 'Prüfe Event, Bildauswahl und Zielkonflikte.' }, 400);
            const { imported, skipped } = importMedia(selected);
            return json({ imported: imported.map(displayEntry), skipped: skipped.map(displayEntry) });
          }
          return json({ error: 'Nicht gefunden.' }, 404);
        } catch (error) {
          return json({ error: error instanceof Error ? error.message : String(error) }, 500);
        }
      });
    },
  };
}
