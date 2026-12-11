import { eventIssues } from '../lib/event-issues.ts';
import { matchEventIssues, type EventIssue } from '../lib/match-event-issues.ts';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { isLocalRequest } from './local-request.ts';
import type { Plugin } from 'vite';
import { importMedia, inboxImages, mediaImportPaths, planMediaImport, previewEventGalleries, type MediaImportEntry } from '../event/media.ts';
import { readFrontmatter } from '../lib/frontmatter.ts';

const prefix = '/__media-import';
const assets = new Map<string, [filename: string, type: string]>([
  [`${prefix}/page.css`, ['media-import.css', 'text/css']],
]);

function displayEntry({ name, target, dateSource, reason }: MediaImportEntry) {
  return { name, target, dateSource, reason };
}

function revisionFor(plan: MediaImportEntry[]) {
  return createHash('sha256').update(JSON.stringify(plan)).digest('hex');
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

function preview(plan: MediaImportEntry[], eventsRoot: string, issues: EventIssue[]) {
  return {
    revision: revisionFor(plan),
    galleries: previewEventGalleries(plan),
    files: plan.map(entry => ({
      ...displayEntry(entry), metadata: entry.metadata, camera: entry.camera, event: entry.event,
      credit: entry.credit, issueMatches: matchEventIssues(entry.event, issues),
      isTicket: entry.galleryImage?.kind === 'ticket',
      isPhoto: entry.galleryImage?.kind === 'photo',
      startTime: ticketStartTime(entry, eventsRoot),
    })),
  };
}

export type MediaImportPreview = ReturnType<typeof preview>;
export type MediaImportResult = { imported: ReturnType<typeof displayEntry>[]; skipped: ReturnType<typeof displayEntry>[] };

export default function mediaImportDevPlugin(): Plugin {
  return {
    name: 'mysteryland-local-media-import',
    apply: 'serve',
    configureServer(server) {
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

          const paths = mediaImportPaths(server.config.root);
          if (req.method === 'GET' && requestPath === `${prefix}/preview`) {
            const eventsRoot = path.resolve(server.config.root, process.env.EVENTS_ROOT || 'src/content/docs/events');
            const plan = planMediaImport(paths);
            return json(preview(plan, eventsRoot, plan.length ? await eventIssues() : []));
          }

          if (req.method === 'GET' && requestPath === `${prefix}/image`) {
            const name = new URL(req.url || '/', 'http://localhost').searchParams.get('name');
            const file = inboxImages(paths.inboxDir).find(candidate => path.basename(candidate) === name);
            if (!file) return json({ error: 'Bild nicht gefunden.' }, 404);
            const extension = path.extname(file).slice(1).toLowerCase();
            const bytes = fs.readFileSync(file);
            res.setHeader('Content-Type', `image/${extension === 'jpg' ? 'jpeg' : extension}`);
            return res.end(bytes);
          }

          if (req.method === 'POST' && requestPath === `${prefix}/import`) {
            const plan = planMediaImport(paths);
            if (req.headers['x-import-revision'] !== revisionFor(plan)) {
              return json({ error: 'Die Inbox hat sich geändert. Prüfe die aktualisierte Vorschau.' }, 409);
            }
            const { imported, skipped } = importMedia(plan);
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
