import type { HastPluginDefinition } from 'satteri';

const excluded = new Set(['Quellen', 'Video', 'Videos', 'Setlist', 'Setlists', 'Setlisten']);

export const ignoreSearchSections: HastPluginDefinition = {
  name: 'pagefind-ignore-sections',
  before(root, ctx) {
    let ignore = false;
    for (const node of root.children) {
      if (node.type === 'element') {
        if (node.tagName === 'h1' || node.tagName === 'h2') {
          ignore = node.tagName === 'h2' && excluded.has(ctx.textContent(node).trim());
        }
        if (ignore) ctx.setProperty(node, 'data-pagefind-ignore', '');
      } else if (ignore && node.type === 'mdxJsxFlowElement') {
        // Components such as Card and YouTubeVideos do not forward extra HTML attributes.
        ctx.wrapNode(node, {
          type: 'element', tagName: 'div', properties: { 'data-pagefind-ignore': '' }, children: [],
        });
      }
    }
  },
};
