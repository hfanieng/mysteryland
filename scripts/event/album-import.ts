import fs from 'node:fs';
import path from 'node:path';
import { appendStringValue } from '../lib/frontmatter.ts';
import { readEventDocument } from '../lib/write-event-revision.ts';
import { findDuplicateCover, isAsin } from './album-cover.ts';

function decodeHtml(value = '') {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/\s+/g, ' ')
    .trim();
}

function productData(html: string) {
  const title = decodeHtml(
    html.match(/<span[^>]+id=["']productTitle["'][^>]*>([\s\S]*?)<\/span>/i)?.[1]
      ?.replace(/<[^>]+>/g, '')
    || html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i)?.[1]
    || '',
  );
  const image = decodeHtml(
    html.match(/"hiRes"\s*:\s*"([^"]+)"/)?.[1]
    || html.match(/"large"\s*:\s*"([^"]+)"/)?.[1]
    || html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i)?.[1]
    || '',
  ).replace(/\\u0026/g, '&').replace(/\\\//g, '/');

  return { title, image };
}

function albumCard(title: string, variable: string, productUrl: string) {
  return [
    `<Card title=${JSON.stringify(title)} icon="seti:audio">`,
    `    <a href=${JSON.stringify(productUrl)} target="_blank" rel="noopener noreferrer">`,
    `        <Image src={${variable}} alt=${JSON.stringify(title)} width={300} height={300} />`,
    '    </a>',
    '</Card>',
  ].join('\n');
}

function coverExtension(imageUrl: string) {
  const extension = new URL(imageUrl).pathname.match(/\.(jpe?g|png|webp)$/i)?.[1]?.toLowerCase() || 'jpg';
  return extension === 'jpeg' ? 'jpg' : extension;
}

function existingCover(coversRoot: string, asin: string) {
  if (!fs.existsSync(coversRoot)) return '';
  return fs.readdirSync(coversRoot).find((name) => new RegExp(`^${asin}\\.(?:jpe?g|png|webp)$`, 'i').test(name)) || '';
}

function addImport(body: string, statement: string) {
  const last = [...body.matchAll(/^import .+;$/gm)].at(-1);
  if (!last) return statement + '\n' + body;
  const at = last.index + last[0].length;
  return body.slice(0, at) + '\n' + statement + body.slice(at);
}

function updateAlbumSection(body: string, card: string) {
  const albumHeading = /^## Album[ \t]*$/m;
  const match = albumHeading.exec(body);
  if (!match) return `${body.trimEnd()}\n\n## Album\n\n${card}\n`;

  const contentStart = match.index + match[0].length;
  const nextHeading = /^##\s+/gm;
  nextHeading.lastIndex = contentStart;
  const next = nextHeading.exec(body);
  const contentEnd = next?.index ?? body.length;
  const current = body.slice(contentStart, contentEnd).trim();
  const placeholderCard = /^<Card title=["']Album["'] icon=["']seti:audio["']>\s*(?:TBA|TODO)\s*<\/Card>$/s;
  const replacement = !current || current === 'TBA' || current === 'TODO' || placeholderCard.test(current)
    ? `\n\n${card}\n\n`
    : `\n\n${current}\n\n${card}\n\n`;

  return `${body.slice(0, contentStart)}${replacement}${body.slice(contentEnd)}`;
}

export function insertAlbum(body: string, asin: string, coverName: string, title: string, url: string) {
  const variable = `album${asin}`;
  if (!/^import\s+\{[^}]*\bImage\b[^}]*\}\s+from\s+['"]astro:assets['"];?$/m.test(body)) {
    body = addImport(body, "import { Image } from 'astro:assets';");
  }
  if (!new RegExp(`^import\\s+${variable}\\s+from\\s`, 'm').test(body)) {
    body = addImport(body, `import ${variable} from '../../../gallery/cover/${coverName}';`);
  }
  return updateAlbumSection(body, albumCard(title, variable, url));
}

async function loadProduct(productUrl: string, asin: string) {
  const response = await fetch(productUrl, {
    headers: {
      'accept-language': 'de-DE,de;q=0.9,en;q=0.8',
      'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/124 Safari/537.36',
    },
  });

  if (!response.ok) {
    throw new Error(`Amazon request failed: ${response.status} ${response.statusText}`);
  }

  const product = productData(await response.text());
  if (!product.title || !product.image) {
    throw new Error(`Could not read album title and cover for ASIN ${asin}`);
  }

  return product;
}

async function saveCover(coversRoot: string, asin: string, image: string) {
  const coverName = existingCover(coversRoot, asin) || `${asin}.${coverExtension(image)}`;
  const coverPath = path.join(coversRoot, coverName);
  if (!fs.existsSync(coverPath)) {
    const coverResponse = await fetch(image);
    if (!coverResponse.ok) {
      throw new Error(`Album cover request failed: ${coverResponse.status} ${coverResponse.statusText}`);
    }
    const coverBuffer = Buffer.from(await coverResponse.arrayBuffer());
    const duplicate = findDuplicateCover(coversRoot, asin, coverBuffer);
    if (duplicate) {
      throw new Error(`Album cover for ${asin} is identical to ${duplicate}. The product image was not saved; verify the Amazon product data.`);
    }
    fs.mkdirSync(coversRoot, { recursive: true });
    fs.writeFileSync(coverPath, coverBuffer);
  }

  return coverName;
}

export async function addAlbum(eventDate: string, asin: string, options: {
  eventsRoot: string; coversRoot: string; amazonHost: string; affiliateTag: string;
}) {
  if (!isAsin(asin)) throw new Error('Invalid ASIN');
  const { file, original, frontmatter, save } = readEventDocument(options.eventsRoot, eventDate);
  if (original.includes(`/dp/${asin}`)) throw new Error(`ASIN already exists in ${file}: ${asin}`);

  const url = `https://${options.amazonHost}/dp/${asin}`;
  const product = await loadProduct(url, asin);
  const cover = await saveCover(options.coversRoot, asin, product.image);
  const body = insertAlbum(frontmatter.body, asin, cover, product.title, `${url}?tag=${options.affiliateTag}`)
    .replace(/\r?\n/g, frontmatter.newline);
  save(appendStringValue({ ...frontmatter, body }, 'asin', asin));
  return { file, title: product.title };
}
