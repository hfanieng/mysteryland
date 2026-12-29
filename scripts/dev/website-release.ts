import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { github } from '../lib/github-api.ts';
import { syncEventGallery } from '../event/gallery.ts';
import { galleryDirectory } from '../lib/event-files.ts';
import { isEventDate } from '../../src/lib/event-date.ts';

const repo = 'hfanieng/mysteryland';
type Deployment = {
  status: 'unavailable' | 'pending' | 'failed' | 'different' | 'matching';
  url?: string;
  sha?: string;
  run?: string;
};
type Check = { snapshot: string; passed: boolean; at: string };
type Confirmation = { revision: string; run: string; at: string };

function snapshot(root: string) {
  const sources = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard',
    '--', 'src', 'scripts', 'public', 'tests', 'vendor', 'package.json', 'package-lock.json', 'tsconfig.json',
    'astro.config.ts', 'playwright.config.ts', ':!src/content/gallery/inbox'],
    { cwd: root, encoding: 'utf8' });
  const hash = createHash('sha256');
  for (const name of sources.split('\0').filter(Boolean).sort()) {
    const stat = fs.statSync(path.join(root, name), { throwIfNoEntry: false });
    if (stat) hash.update(JSON.stringify([name, stat.size, stat.mtimeMs]));
  }
  return hash.digest('hex');
}

function verify(root: string) {
  return new Promise<boolean>(resolve => {
    const child = spawn('npm', ['run', 'verify'], { cwd: root, stdio: ['ignore', 'inherit', 'inherit'] });
    child.on('error', () => resolve(false));
    child.on('close', code => resolve(code === 0));
  });
}

function blob(file: string) {
  const bytes = fs.readFileSync(file);
  return createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
}

async function deployment(root: string, files: string[], api: typeof github): Promise<Deployment> {
  const base = 'repos/' + repo;
  try {
    const run = JSON.parse(await api([base + '/actions/workflows/ci.yml/runs?branch=main&per_page=20',
      '--jq', '[.workflow_runs[] | select(.head_branch=="main" and (.event=="push" or .event=="workflow_dispatch"))][0]']));
    if (!run?.id || !/^[a-f0-9]{40}$/.test(run.head_sha)) return { status: 'unavailable' };
    const info = { sha: run.head_sha, run: run.id + '-' + run.run_attempt,
      url: 'https://github.com/' + repo + '/actions/runs/' + run.id };
    if (run.status !== 'completed') return { ...info, status: 'pending' };
    if (run.conclusion !== 'success') return { ...info, status: 'failed' };
    const jobs = JSON.parse(await api([base + '/actions/runs/' + run.id + '/jobs',
      '--jq', '[.jobs[] | select(.name=="Deploy Astro to mysteryland.biz")]']));
    if (!jobs.some((job: { conclusion: string }) => job.conclusion === 'success')) {
      return { ...info, status: 'failed' };
    }
    const tree = JSON.parse(await api([base + '/git/trees/' + run.head_sha + '?recursive=1',
      '--jq', 'if .truncated then null else [.tree[] | select(.type=="blob") | {key:.path,value:.sha}] | from_entries end']));
    if (!tree) return { ...info, status: 'unavailable' };
    const same = files.every(file => tree[path.relative(root, file)] === blob(file));
    return { ...info, status: same ? 'matching' : 'different' };
  } catch {
    return { status: 'unavailable' };
  }
}

export function websiteRelease(root: string, api = github, runVerify = verify) {
  const dir = path.join(root, '.local', 'website');
  const read = <T>(name: string): T | undefined => {
    const file = path.join(dir, name + '.json');
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : undefined;
  };
  function save(name: string, value: Check | Confirmation) {
    fs.mkdirSync(dir, { recursive: true });
    const temp = path.join(dir, randomUUID() + '.tmp');
    fs.writeFileSync(temp, JSON.stringify(value), { flag: 'wx' });
    fs.renameSync(temp, path.join(dir, name + '.json'));
  }
  let running = false;
  function local() {
    if (running) return { status: 'running' as const };
    const result = read<Check>('verify');
    if (!result) return { status: 'none' as const };
    const status = result.snapshot !== snapshot(root) ? 'stale' : result.passed ? 'passed' : 'failed';
    return { status, at: result.at };
  }
  function start() {
    if (running) return;
    const before = snapshot(root);
    running = true;
    void runVerify(root).then(passed => save('verify', { snapshot: before, passed, at: new Date().toISOString() }))
      .catch(error => console.error('Fehler bei npm run verify', error))
      .finally(() => { running = false; });
  }
  async function status(date: string, action: 'status' | 'verify' | 'deployment' | 'confirm', token?: string) {
    if (!isEventDate(date)) throw new Error('Ungültiges Eventdatum.');
    const galleryRoot = path.join(root, 'src/content/gallery');
    const eventsRoot = path.join(root, 'src/content/docs/events');
    const gallery = () => syncEventGallery(date, { galleryRoot, eventsRoot, write: false });
    const plan = gallery();
    if (plan.changed) throw new Error('Bitte zuerst die lokale Galerie abgleichen.');
    if (action === 'verify') start();
    const files = [plan.eventFile, ...plan.items.map(item => path.join(galleryDirectory(galleryRoot, date), item.filename))];
    const remote = action === 'deployment' || action === 'confirm' ? await deployment(root, files, api) : undefined;
    if (remote && plan.revision !== gallery().revision) throw new Error('Galerie geändert. Bitte erneut prüfen.');
    const check = local();
    const key = remote?.status === 'matching' && check.status === 'passed'
      ? plan.revision + ':' + remote.run : undefined;
    if (action === 'confirm') {
      if (!key || key !== token) throw new Error('Prüfung oder Deployment nicht mehr aktuell. Bitte erneut prüfen.');
      save(date, { revision: plan.revision, run: remote!.run!, at: new Date().toISOString() });
    }
    const record = read<Confirmation>(date);
    const confirmedAt = key && record?.revision === plan.revision && record.run === remote?.run ? record.at : undefined;
    return { check, remote, key, confirmedAt, imageCount: plan.imageCount };
  }
  return { status };
}

export type WebsiteStatus = Awaited<ReturnType<ReturnType<typeof websiteRelease>['status']>>;
