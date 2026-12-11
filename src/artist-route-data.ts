import { defineRouteMiddleware } from '@astrojs/starlight/route-data';
import { artistToursHeading, getArtistArchive } from './lib/artist-archive';

export const onRequest = defineRouteMiddleware(async ({ locals }, next) => {
  const { entry, toc } = locals.starlightRoute;
  const { artistArchive, artistName, aliases } = entry.data;

  if (artistArchive && artistName && toc) {
    const { tourGroups } = await getArtistArchive(artistName, aliases, locals);
    if (tourGroups.length > 0) {
      toc.items.push({
        ...artistToursHeading,
        depth: 2,
        children: tourGroups.map(({ slug, text }) => ({ slug, text, depth: 3, children: [] })),
      });
    }
  }

  await next();
});
