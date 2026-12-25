import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createWorkspace, DraftConflict } from './workspace.ts';

import type { Plugin } from 'vite';
import { isLocalRequest } from '../dev/local-request.ts';

const prefix = '/__social';
export default function socialDevPlugin(root: string): Plugin {
  const workspace = createWorkspace(root);
  return {
    name: 'mysteryland-local-social',
    apply: 'serve',
    // No routes, injected scripts, middleware or assets in the production build.
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url || '/', 'http://localhost');
        if (url.pathname !== prefix && !url.pathname.startsWith(`${prefix}/`)) return next();
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('X-Frame-Options', 'DENY');
        res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'");
        const json = (value: unknown, status = 200) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(value)); };
        if (!isLocalRequest(req)) return json({ error: 'Nur lokal und mit gleicher Herkunft verfügbar.' }, 403);
        const date = url.searchParams.get('date') ?? '';
        const phase = url.searchParams.get('phase') ?? '';
        try {
          if (req.method === 'GET') {
            if (url.pathname === prefix || url.pathname === prefix + '/') {
              res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'");
              return next();
            }
            const assets: Record<string, [string, string]> = { '/__social/console.js': ['console.js', 'text/javascript'], '/__social/console.css': ['console.css', 'text/css'] };
            const asset = assets[url.pathname];
            if (asset) { res.setHeader('Content-Type', `${asset[1]}; charset=utf-8`); return res.end(fs.readFileSync(fileURLToPath(new URL(asset[0], import.meta.url)))); }
            if (url.pathname === `${prefix}/events`) return json(workspace.list());
            if (url.pathname === `${prefix}/draft`) return json(workspace.detail(date, phase));
            if (url.pathname === `${prefix}/media`) { res.setHeader('Content-Type', 'image/jpeg'); return res.end(fs.readFileSync(workspace.mediaPath(url.searchParams.get('file') || ''))); }
            return json({ error: 'Nicht gefunden.' }, 404);
          }
          if (req.method !== 'POST' || url.pathname !== `${prefix}/draft`) return json({ error: 'Nicht erlaubt.' }, 405);
          let body = '';
          for await (const chunk of req) { body += chunk; if (body.length > 100000) throw new Error('Eingabe zu groß.'); }
          const input = JSON.parse(body);
          if (input.action === 'story') return json(await workspace.saveStory(date, phase, input));
          return json(input.action === 'generate' ? await workspace.generate(date, phase, input) : workspace.mutate(date, phase, input));
        } catch (error) { return json({ error: error instanceof Error ? error.message : String(error) }, error instanceof DraftConflict ? 409 : 400); }
      });
    },
  };
}
