import { ignoreSearchSections } from './scripts/lib/search-sections.ts';
import { defineConfig } from 'astro/config';
import preact from '@astrojs/preact';
import sitemap from '@astrojs/sitemap';
import starlight from '@astrojs/starlight';
import icon from 'astro-icon';
import path from 'node:path';
import { eventSidebar } from './scripts/lib/event-sidebar.ts';
import socialDevPlugin from './scripts/social/dev-plugin.ts';
import issueDevPlugin from './scripts/dev/issue.ts';
import { internalOverview, internalTools, internalOverviewDevPlugin } from './scripts/dev/internal-pages.ts';
import mediaImportDevPlugin from './scripts/dev/media-import.ts';

// https://astro.build/config
export default defineConfig({
    site: 'https://mysteryland.biz',
    server: { port: 4322 },
    image: {
        domains: ['m.media-amazon.com'],
        service: { entrypoint: './src/lib/event-photo-image-service.ts' },
    },
    integrations: [
        {
            name: 'local-workspace-pages',
            hooks: {
                'astro:config:setup': ({ command, injectRoute }) => {
                    if (command !== 'dev') return;
                    for (const { path, entrypoint } of [internalOverview, ...internalTools]) {
                        injectRoute({ pattern: path, entrypoint });
                    }
                },
            },
        },
        {
            name: 'search-sections',
            hooks: {
                'astro:config:setup': ({ config }) => {
                    const { options } = config.markdown.processor;
                    if (options && 'hastPlugins' in options && Array.isArray(options.hastPlugins)) {
                        options.hastPlugins.push(ignoreSearchSections);
                    }
                },
            },
        },
        preact(),
        sitemap({
            filter: (page) => !new URL(page).pathname.startsWith('/artists/'),
        }),
        starlight({
            title: "Mysteryland",
            description: "Persönliches Konzertarchiv mit Tickets, Fotos, Setlists, Alben und Erinnerungen zu Konzerten, Festivals und Live-Musik seit 1979.",
            favicon: '/favicon.png',
            locales: {
                root: {
                    label: 'Deutsch',
                    lang: 'de',
                },
            },
            head: [
                { tag: 'meta', attrs: { name: 'viewport', content: 'width=device-width, initial-scale=1' } },
                { tag: 'link', attrs: { rel: 'icon', type: 'image/x-icon', href: '/favicon.ico' } },
                { tag: 'link', attrs: { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' } },
                { tag: 'script', attrs: { async: true, defer: true, 'data-website-id': '76cfab5c-bdba-4584-a2f7-1c030b088c66', src: 'https://analytics.mysteryland.biz/script.js' } },
            ],
            customCss: [
                './src/styles/token.css',
                './src/styles/custom.css',
            ],
            routeMiddleware: './src/artist-route-data.ts',
            components: {
                Head: './src/components/Head.astro',
                PageTitle: './src/components/PageTitle.astro',
                SiteTitle: './src/components/SiteTitle.astro',
                SocialIcons: './src/components/SocialIcons.astro',
                ThemeProvider: './src/components/ThemeProvider.astro',
                TableOfContents: './src/components/TableOfContents.astro',
            },
            social: [
                {icon: 'github', label:'github', href: 'https://github.com/hfanieng/mysteryland'},
                {icon: 'discord', label:'discord', href: 'https://discord.gg/GEdQ3xg6t6'},
                {icon: 'linkedin', label: 'linkedin', href: 'https://www.linkedin.com/in/hfanieng/'},
                {icon: 'twitch', label: 'twitch', href: 'https://www.twitch.tv/mysteryland1909'},
                {icon: 'youtube', label: 'youtube', href: 'http://www.youtube.com/@mysterylanddotbiz'},
                {icon: 'instagram', label: 'instagram', href: 'https://www.instagram.com/heikofanieng/'},
                {icon: 'facebook', label: 'facebook', href: 'https://www.facebook.com/Mysteryland1909'},
            ],
            logo: {
                src: './src/assets/mysteryland.png',
                replacesTitle: true,
            },
            sidebar: eventSidebar(path.resolve('./src/content/docs/events')),
        }),
        icon({
            include: {
                lucide: ['*'],
            },
        }),
    ],
    vite: {
        // Local editing and approvals are served only by the existing dev server.
        plugins: [internalOverviewDevPlugin(), socialDevPlugin(process.cwd()), mediaImportDevPlugin(), issueDevPlugin()],
        server: { strictPort: true },
        resolve: {
            alias: {
                '@': path.resolve('./src'),
                '@components': path.resolve('./src/components'),
            },
        },
    },
});
