import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { importMedia, inboxImages, mediaImportPaths, planMediaImport } from '../../src/scripts/event/media.mjs';

const prefix = '/__media-import';
const assets = new Map([
  [prefix, ['media-import.html', 'text/html']],
  [`${prefix}/`, ['media-import.html', 'text/html']],
  [`${prefix}/page.js`, ['media-import.js', 'text/javascript']],
  [`${prefix}/page.css`, ['media-import.css', 'text/css']],
]);

function isLocalRequest(req) {
  const host = req.headers.host || '';
  const origin = req.headers.origin;
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
    && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host)
    && (origin === `http://${host}` || (!origin && req.method === 'GET'));
}

function displayEntry({ name, target, dateSource, reason }) {
  return { name, target, dateSource, reason };
}

function preview(plan) {
  const revision = createHash('sha256').update(JSON.stringify(plan)).digest('hex');
  return { revision, files: plan.map(displayEntry) };
}

export default function mediaImportDevPlugin() {
  return {
    name: 'mysteryland-local-media-import',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const requestPath = (req.url || '/').split('?')[0];
        if (requestPath !== prefix && !requestPath.startsWith(`${prefix}/`)) return next();

        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('X-Frame-Options', 'DENY');
        res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'");

        function json(value, status = 200) {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify(value));
        }

        if (!isLocalRequest(req)) return json({ error: 'Diese Seite ist nur lokal verfügbar.' }, 403);

        try {
          const asset = assets.get(requestPath);
          if (req.method === 'GET' && asset) {
            const [file, type] = asset;
            res.setHeader('Content-Type', `${type}; charset=utf-8`);
            return res.end(fs.readFileSync(new URL(file, import.meta.url)));
          }

          const paths = mediaImportPaths(server.config.root);
          if (req.method === 'GET' && requestPath === `${prefix}/preview`) {
            return json(preview(planMediaImport(paths)));
          }

          if (req.method === 'GET' && requestPath === `${prefix}/image`) {
            const name = new URL(req.url, 'http://localhost').searchParams.get('name');
            const file = inboxImages(paths.inboxDir).find(candidate => path.basename(candidate) === name);
            if (!file) return json({ error: 'Bild nicht gefunden.' }, 404);
            const extension = path.extname(file).slice(1).toLowerCase();
            const bytes = fs.readFileSync(file);
            res.setHeader('Content-Type', `image/${extension === 'jpg' ? 'jpeg' : extension}`);
            return res.end(bytes);
          }

          if (req.method === 'POST' && requestPath === `${prefix}/import`) {
            const plan = planMediaImport(paths);
            if (req.headers['x-import-revision'] !== preview(plan).revision) {
              return json({ error: 'Die Inbox hat sich geändert. Prüfe die aktualisierte Vorschau.' }, 409);
            }
            const { imported, skipped } = importMedia(plan);
            return json({ imported: imported.map(displayEntry), skipped: skipped.map(displayEntry) });
          }
          return json({ error: 'Nicht gefunden.' }, 404);
        } catch (error) {
          return json({ error: error.message }, 500);
        }
      });
    },
  };
}
