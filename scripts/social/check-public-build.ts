import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { internalOverview, internalTools } from '../dev/internal-pages.ts';

const internalRoute = new RegExp(`/(?:${[internalOverview, ...internalTools].map(page => page.path.slice(1)).join('|')})(?:/|\\b)`);

export function checkPublicBuild(root = 'dist') {
  const leaks = fs.readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(name => {
    if (/(^|[/\\])(\.social|social-outbox)([/\\]|$)/.test(name)) return true;
    if (internalRoute.test('/' + name.replaceAll('\\', '/'))) return true;
    if (!/\.(html|js|json|xml|css|txt)$/.test(name)) return false;
    const content = fs.readFileSync(path.join(root, name), 'utf8');
    return internalRoute.test(content) || /data-social-local-console|\.social\/packs/.test(content);
  });
  if (leaks.length) throw new Error(`Interne Inhalte im öffentlichen Build: ${leaks.join(', ')}`);
  return true;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  checkPublicBuild();
  console.log('Public build contains no internal workspaces.');
}
