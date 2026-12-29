import assert from 'node:assert/strict';
import test from 'node:test';
import { markdownToHtml, mdxToJs } from 'satteri';
import { ignoreSearchSections } from '../../scripts/lib/search-sections.ts';

test('Pagefind skips the Quellen heading and its contents, preserving links and the next section', async () => {
  const { html } = await markdownToHtml([
    '## Broilers', 'Düsseldorf', '## Quellen', '- [Shop](https://example.org/)',
    '### Weitere Links', 'Konzertbericht', '## Album', 'Banda',
  ].join('\n\n'), { hastPlugins: [ignoreSearchSections] });
  assert.match(html, /<h2>Broilers<\/h2>/);
  assert.match(html, /<h2 data-pagefind-ignore="">Quellen<\/h2>/);
  assert.match(html, /<ul data-pagefind-ignore="">\s*<li><a href="https:\/\/example.org\/">Shop<\/a>/);
  assert.match(html, /<p data-pagefind-ignore="">Konzertbericht<\/p>/);
  assert.match(html, /<h2>Album<\/h2>\s*<p>Banda<\/p>/);
});

test('Pagefind ignores video and setlist components without hiding the album card', async () => {
  for (const heading of ['Video', 'Videos', 'Setlist', 'Setlists', 'Setlisten']) {
    const component = heading.startsWith('Video') ? 'YouTubeVideos' : 'Card';
    const { code } = await mdxToJs([
      '## ' + heading, '<' + component + ' />', '## Album', '<Card />',
    ].join('\n\n'), { hastPlugins: [ignoreSearchSections] });
    const [section, album] = code.split('"Album"');
    assert.equal(section.match(/data-pagefind-ignore/g)?.length, 2);
    assert.ok(section.includes(component));
    assert.doesNotMatch(album, /data-pagefind-ignore/);
  }
});
