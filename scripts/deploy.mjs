// Publishes dist/ to the gh-pages branch (GitHub Pages). Keeps recordings/ already published there,
// so an earlier video link never breaks.
// Usage: npm run build && node scripts/deploy.mjs [video-file ...]
import { cpSync, mkdirSync, mkdtempSync, existsSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';

const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const remote = git(['remote', 'get-url', 'origin']);
const sha = git(['rev-parse', 'HEAD']);
const email = git(['config', 'user.email']);
const name = git(['config', 'user.name']);

const work = mkdtempSync(join(tmpdir(), 'pages-'));
const hasBranch = git(['ls-remote', '--heads', 'origin', 'gh-pages']) !== '';
if (hasBranch) git(['clone', '-q', '--branch', 'gh-pages', '--single-branch', remote, work]);
else {
  git(['init', '-q', '-b', 'gh-pages', work]);
  git(['remote', 'add', 'origin', remote], work);
}
git(['config', 'user.email', email], work);
git(['config', 'user.name', name], work);
git(['config', 'core.autocrlf', 'false'], work);

cpSync('dist', work, { recursive: true });
writeFileSync(join(work, '.nojekyll'), '');
mkdirSync(join(work, 'recordings'), { recursive: true });
for (const video of process.argv.slice(2)) {
  if (!existsSync(video)) throw new Error(`no such file: ${video}`);
  cpSync(video, join(work, 'recordings', basename(video)));
}
git(['add', '-A'], work);
if (git(['status', '--porcelain'], work)) {
  git(['commit', '-qm', `Deploy ${sha}`], work);
  git(['push', '-q', 'origin', 'gh-pages'], work);
  console.log('deployed', sha);
} else console.log('nothing to deploy');
rmSync(work, { recursive: true, force: true });
