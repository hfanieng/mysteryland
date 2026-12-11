import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('deploy:ssh rejects internal content in DEPLOY_DIST before tar, scp or ssh', context => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mysteryland-deploy-'));
  context.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const directory of ['dist', 'release']) {
    const output = path.join(root, directory);
    fs.mkdirSync(output);
    fs.writeFileSync(path.join(output, 'index.html'), '<h1>Mysteryland</h1>');
    fs.writeFileSync(path.join(output, '.htaccess'), '');
  }
  fs.writeFileSync(path.join(root, 'release', 'menu.html'), '<a href="/__intern/">Intern</a>');

  const bin = path.join(root, 'bin');
  fs.mkdirSync(bin);
  for (const command of ['tar', 'scp', 'ssh']) {
    fs.writeFileSync(path.join(bin, command), `#!/bin/sh\necho ${command} >> commands.log\n`, { mode: 0o755 });
  }
  const result = spawnSync(process.execPath, [path.resolve('scripts/deploy/ssh-deploy-astro.ts')], {
    cwd: root,
    env: { PATH: bin, DEPLOY_DIST: 'release', DEPLOY_HOST: 'test.invalid', DEPLOY_USER: 'test' },
    encoding: 'utf8',
  });
  assert.ifError(result.error);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Interne Inhalte im öffentlichen Build: menu\.html/);
  assert.equal(fs.existsSync(path.join(root, 'commands.log')), false);
  assert.equal(fs.existsSync(path.join(root, '.deploy')), false);
});
