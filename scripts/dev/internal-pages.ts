import type { Plugin } from 'vite';
import { isLocalRequest } from './local-request.ts';

export const internalOverview = {
  title: 'Interne Werkzeuge',
  path: '/__intern',
  entrypoint: './scripts/dev/internal-overview.astro',
};

export const internalTools = [
  { title: 'Event-Issue', path: '/__issue', entrypoint: './scripts/dev/issue.astro' },
  { title: 'Social-Werkstatt', path: '/__social', entrypoint: './scripts/social/console.astro' },
  { title: 'Bildimport', path: '/__media-import', entrypoint: './scripts/dev/media-import.astro' },
];

export function internalOverviewDevPlugin(): Plugin {
  return {
    name: 'mysteryland-internal-overview',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const pathname = request.url?.split('?')[0];
        if (pathname !== internalOverview.path && pathname !== internalOverview.path + '/') return next();

        response.setHeader('Cache-Control', 'no-store');
        if (request.method !== 'GET' || !isLocalRequest(request)) {
          response.statusCode = 403;
          response.end('Nur lokal verfügbar.');
          return;
        }
        next();
      });
    },
  };
}
