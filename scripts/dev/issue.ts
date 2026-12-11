import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import type { IncomingMessage } from 'node:http';
import type { Plugin } from 'vite';
import { updateEventIssue } from './update-event-issue.ts';
import { lookupPhotosItem } from './photos-intake.ts';
import { isLocalRequest } from './local-request.ts';
import { issueCatalog, createEventIssue } from './issue-github.ts';
import { mediaImportPaths, readIssueImage } from '../event/media.ts';

async function readBody(request: IncomingMessage, limit: number) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw new Error('Datei oder Eingabe zu groß.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export default function issueDevPlugin(): Plugin {
  return {
    name: 'mysteryland-local-event-issue',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const path = request.url?.split('?')[0];
        if (path !== '/__issue' && !path?.startsWith('/__issue/')) return next();
        response.setHeader('Cache-Control', 'no-store');
        if (!isLocalRequest(request)) {
          response.statusCode = 403;
          return response.end('Nur lokal verfügbar.');
        }
        if (request.method === 'GET' && (path === '/__issue/' || path === '/__issue')) {
          response.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; img-src blob:; connect-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
          response.setHeader('Content-Type', 'text/html; charset=utf-8');
          return next();
        }
        response.setHeader('Content-Type', 'application/json; charset=utf-8');
        try {
          if (path === '/__issue/catalog' && request.method === 'GET') {
            const { fields, ...options } = await issueCatalog();
            return response.end(JSON.stringify(options));
          }
          if (path === '/__issue/image' && request.method === 'POST') {
            const name = basename(decodeURIComponent(String(request.headers['x-image-name'] ?? '')));
            if (!name) throw new Error('Bilddatei fehlt.');
            const bytes = await readBody(request, 40 * 1024 * 1024);
            const dir = await mkdtemp(join(tmpdir(), 'mysteryland-issue-'));
            try {
              const file = join(dir, 'image');
              await writeFile(file, bytes);
              const { galleryRoot, exiftool } = mediaImportPaths(server.config.root);
              const { item: photos, notice } = await lookupPhotosItem(name);
              const result = readIssueImage(file, name, exiftool, photos);
              const timestamp = name.match(/^(\d{4})-(\d{2})-(\d{2})_\d{2}-\d{2}-\d{2}\.(?:jpe?g|png|webp)$/i);
              let archive;
              if (timestamp && (!result.name || !result.keywords.length)) {
                const candidate = join(galleryRoot, ...timestamp.slice(1, 4), name);
                if (existsSync(candidate)) {
                  const local = readIssueImage(candidate, name, exiftool);
                  if ((local.name && !result.name) || (local.keywords.length && !result.keywords.length)) archive = local;
                }
              }
              return response.end(JSON.stringify({ ...result, archive, photos, notice }));
            } finally {
              await rm(dir, { recursive: true, force: true });
            }
          }
          if (path === '/__issue/update' && request.method === 'POST') {
            const {number,change} = JSON.parse((await readBody(request, 64 * 1024)).toString());
            const result = await updateEventIssue(number,change);
            response.statusCode = result.conflict ? 409 : 200;
            return response.end(JSON.stringify(result));
          }
          if (path === '/__issue/create' && request.method === 'POST') {
            const input = JSON.parse((await readBody(request, 64 * 1024)).toString());
            const url = await createEventIssue(input);
            return response.end(JSON.stringify({ url }));
          }
          response.statusCode = 404;
          response.end('{}');
        } catch (error) {
          response.statusCode = 400;
          response.end(JSON.stringify({ error: error instanceof Error ? error.message : 'Anfrage fehlgeschlagen.' }));
        }
      });
    },
  };
}
