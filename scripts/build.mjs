// Copies app/ to dist/ and stamps the git commit into the page (R6: <meta name="build"> + footer).
// Usage: node scripts/build.mjs   (commit first: the stamped sha must be the build you deploy)
import { cpSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { execSync } from 'node:child_process';

const sha = execSync('git rev-parse HEAD').toString().trim();
const dirty = execSync('git status --porcelain -- app').toString().trim();
if (dirty) console.warn('warning: app/ has uncommitted changes; the stamped sha will not match them');

rmSync('dist', { recursive: true, force: true });
cpSync('app', 'dist', { recursive: true });
const html = readFileSync('dist/index.html', 'utf8').replaceAll('__BUILD_SHA__', sha);
writeFileSync('dist/index.html', html);
console.log('built dist/ at', sha);
