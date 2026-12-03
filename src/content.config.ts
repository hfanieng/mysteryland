// src/content.config.ts
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import * as z from 'astro/zod';
import { docsLoader } from '@astrojs/starlight/loaders';
import { docsSchema } from '@astrojs/starlight/schema';

const docsCollection = defineCollection({
  loader: docsLoader(),
  schema: docsSchema({
    extend: z.object({
      tags: z.array(z.string()).optional(),
      displayTitle: z.string().optional(),
      subtitle: z.string().optional(),
      city: z.string().optional(),
      venue: z.string().optional(),
      country: z.string().optional(),
      tour: z.string().optional(),
      artist: z.array(z.string()).optional(),
      runningOrder: z.array(z.object({
        artist: z.string(),
        start: z.string().regex(/^\d{2}:\d{2}$/),
        end: z.string().regex(/^\d{2}:\d{2}$/).optional(),
      })).optional(),
      performingAs: z.string().optional(),
      artistName: z.string().optional(),
      artistPage: z.string().optional(),
      artistArchive: z.boolean().optional(),
      artistType: z.enum(['Band', 'Solo', 'Projekt', 'Person', 'TBA']).optional(),
      aliases: z.array(z.string()).optional(),
      members: z.array(z.string()).optional(),
      origin: z.string().optional(),
      artistStatus: z.enum(['active', 'inactive', 'disbanded', 'deceased', 'TBA']).optional(),
      website: z.string().optional(),
      musicbrainzId: z.string().optional(),
      wikidataId: z.string().optional(),
      category: z.enum(['Konzert', 'Festival', 'Lesung', 'Musical', 'TBA']).optional(),
      ticketCategory: z.string().optional(),
      support: z.union([z.string(), z.array(z.string())]).optional(),
      guest: z.union([z.string(), z.array(z.string())]).optional(),
      organizer: z.union([z.string(), z.array(z.string())]).optional(),
      status: z.enum(['scheduled', 'postponed', 'cancelled', 'completed', 'TBA']).optional(),
      asin: z.union([z.string(), z.array(z.string())]).optional(),
      price: z.coerce.number().optional(),
      ticketPurchased: z.boolean().optional(),
      ogImage: z.string().optional(),
      canonicalUrl: z.string().optional(),
      pubDate: z.coerce.date().optional(),
      startTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).optional(),
      endDate: z.coerce.date().optional(),
      updatedDate: z.coerce.date().optional(),
      social: z.object({
        enabled: z.boolean().default(true),
        lead: z.string(),
        hashtags: z.array(z.string()).default([]),
        images: z.array(z.string()).min(1),
      }).optional(),
    }),
  }),
});

const galleryCollection = defineCollection({
  loader: glob({ base: './src/content/gallery', pattern: '**/*.md' }),
  schema: z.object({
    title: z.string(),
    datetime: z.string(),
    filename: z.string(),
    city: z.string().optional(),
    state: z.string().optional(),
    country: z.string().optional(),
    countryCode: z.string().optional(),
    artist: z.string().optional(),
    event: z.string().optional(),
    tags: z.array(z.string()).optional()
  })
});

export const collections = {
  docs: docsCollection,
  gallery: galleryCollection
};
