// Records the plan's flows on the deployed board and writes the video, the ack receipts and the
// video timestamps. The red dot is added by this script only (headless video has no pointer).
// Usage: node tests/record.mjs <url> <out-dir>
import { chromium } from 'playwright';
import { writeFileSync, mkdirSync } from 'node:fs';
const [url, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const size = { width: 1100, height: 720 };
const browser = await chromium.launch({ channel: 'chrome' });
const ctx = await browser.newContext({ viewport: size, locale: 'de-DE', timezoneId: 'Europe/Berlin', recordVideo: { dir: out, size } });
await ctx.addInitScript(() => addEventListener('DOMContentLoaded', () => {
  const dot = document.createElement('div');
  dot.style.cssText = 'position:fixed;width:16px;height:16px;margin:-8px;border-radius:50%;background:rgba(220,0,0,.55);pointer-events:none;z-index:9;left:-50px;top:-50px;transition:transform .15s';
  document.body.append(dot);
  addEventListener('mousemove', (e) => { dot.style.left = e.clientX + 'px'; dot.style.top = e.clientY + 'px'; });
  addEventListener('mousedown', () => (dot.style.transform = 'scale(2.4)'));
  addEventListener('mouseup', () => (dot.style.transform = ''));
}));
const t0 = Date.now();
const page = await ctx.newPage();
const mmss = () => { const s = Math.floor((Date.now() - t0) / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
const events = [];
const note = (what, extra = {}) => { events.push({ at: mmss(), what, ...extra }); console.log(mmss(), what, extra.id ?? '', extra.aimed ? `aimed=${extra.aimed}` : ''); };
const receipts = {};
page.on('console', (m) => { const [tag, id, , receipt] = m.text().split(' '); if (tag === 'ack') receipts[id] = receipt; });

const rows = page.locator('[data-testid="incident-row"]');
const ids = () => rows.evaluateAll((els) => els.map((e) => e.dataset.id));
await page.goto(url);
await rows.first().waitFor();
note('board open', { id: (await ids())[0] });
const sha = await page.locator('meta[name=build]').getAttribute('content');

// watch-board: wait for a new incident on top
let top = (await ids())[0];
await page.waitForFunction((t) => document.querySelector('[data-testid="incident-row"]').dataset.id !== t, top, { timeout: 60000 });
note('new incident on top', { id: (await ids())[0] });

// ack-incident while the list moves: aim at a row, let the next incident arrive, click the same spot
await page.waitForTimeout(1000);
const aimedRow = rows.nth(2);
const aimed = await aimedRow.getAttribute('data-id');
const box = await aimedRow.locator('[data-testid="ack"]').boundingBox();
const x = box.x + box.width / 2, y = box.y + box.height / 2;
top = (await ids())[0];
await page.mouse.move(x, y, { steps: 25 });
note('pointer on Ack', { id: aimed });
await page.waitForFunction((t) => document.querySelector('[data-testid="incident-row"]').dataset.id !== t, top, { timeout: 60000 });
await page.waitForTimeout(250);
const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y).closest('[data-testid="incident-row"]').dataset.id, [x, y]);
const clickAt = mmss();
await page.mouse.click(x, y);
await page.locator(`[data-id="${hit}"] [data-testid="acked"]`).waitFor();
events.push({ at: clickAt, what: 'click after rows moved', id: hit, aimed });
console.log(clickAt, 'click after rows moved', hit, `aimed=${aimed}`);

// ack the row that was meant, then show both stay acked across refreshes
await page.waitForTimeout(2500);
const btn = page.locator(`[data-id="${aimed}"] [data-testid="ack"]`);
await btn.hover();
const secondAt = mmss();
await btn.click();
await page.locator(`[data-id="${aimed}"] [data-testid="acked"]`).waitFor();
events.push({ at: secondAt, what: 'ack of the intended row', id: aimed });
console.log(secondAt, 'ack of the intended row', aimed);
await page.waitForTimeout(10000);
note('still acked after refreshes', { id: aimed });
await page.locator('[data-testid="build-sha"]').scrollIntoViewIfNeeded();
await page.waitForTimeout(3000);

const video = page.video();
await ctx.close();
await video.saveAs(`${out}/board-${sha.slice(0, 7)}.webm`);
await video.delete();
await browser.close();
writeFileSync(`${out}/run.json`, JSON.stringify({ sha, events, receipts }, null, 2));
console.log('sha', sha, 'receipts for', Object.keys(receipts).join(' '));
