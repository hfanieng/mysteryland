import { execFile } from 'node:child_process';

export function github(args: string[], input?: unknown): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile('gh', ['api', ...args], { timeout: 30000, maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) reject(new Error(stderr.trim() || 'GitHub CLI nicht erreichbar. Bitte gh auth status prüfen.'));
      else resolve(stdout);
    });
    child.stdin?.on('error', () => { /* execFile reports the command failure. */ });
    child.stdin?.end(input === undefined ? undefined : JSON.stringify(input));
  });
}

