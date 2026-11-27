// Records the new build: the step-one situation again (rows move under the pointer), now with Ack in
// the incident panel. The red dot is added by this script only (headless video has no pointer).
// Usage: node tests/record-panel.mjs <url> <out-dir>
import { chromium } from 'playwright';
import { writeFileSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const [url, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const size = { width: 1280, height: 800 };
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
const events = [];
const note = (what, extra = {}) => {
  const s = Math.floor((Date.now() - t0) / 1000);
  const at = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  events.push({ at, what, ...extra });
  console.log(at, what, JSON.stringify(extra));
};
const ackCalls = [];
page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.endsWith('/api/ack')) ackCalls.push(u.searchParams.get('id')); });

const rows = page.locator('[data-testid="incident-row"]');
const topId = () => rows.first().getAttribute('data-id');
const panelId = () => page.locator('#panel-id').innerText();
const nextArrival = async () => {
  const top = await topId();
  await page.waitForFunction((t) => document.querySelector('[data-testid="incident-row"]').dataset.id !== t, top, { timeout: 60000 });
};
const centre = async (locator) => { const b = await locator.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };

await page.goto(url);
await rows.first().waitFor();
note('board open', { top: await topId() });
assert.equal(await rows.locator('[data-testid="ack"]').count(), 0, 'no Ack in rows');
await nextArrival();
note('new incident on top, live', { top: await topId() });

// Same move as step one: aim at a row, let the next incident arrive, click the same spot.
await page.waitForTimeout(1000);
const intended = await rows.nth(2).getAttribute('data-id');
const [x, y] = await centre(rows.nth(2));
await page.mouse.move(x, y, { steps: 25 });
note('pointer on row', { id: intended });
await nextArrival();
await page.waitForTimeout(250);
await page.mouse.click(x, y);
const opened = await panelId();
assert.notEqual(opened, intended);
assert.equal(ackCalls.length, 0, 'a row click sends no ack');
note('click after rows moved: panel opens for another incident, nothing acked', { intended, opened });

await page.waitForTimeout(3500);
const intendedRow = page.locator(`[data-testid="incident-row"][data-id="${intended}"]`);
await intendedRow.click();
assert.equal(await panelId(), intended);
note('intended row opened, panel names it', { id: intended });

const [px, py] = await centre(page.locator('[data-testid="panel-ack"]'));
await page.mouse.move(px, py, { steps: 25 });
await nextArrival();
await page.waitForTimeout(1500);
assert.equal(await panelId(), intended, 'panel stays on its incident while the list moves');
note('list moved, panel unchanged', { id: intended });
await page.mouse.click(px, py);
await intendedRow.locator('[data-testid="acked"]').waitFor();
assert.deepEqual(ackCalls, [intended]);
assert.equal(await page.locator('[data-testid="acked"]').count(), 1);
note('panel Ack: the intended incident is acked', { id: intended });

await page.waitForTimeout(8000);
await page.locator('#panel-close').click();
note('panel closed, row still acked', { id: intended });
await page.waitForTimeout(3000);

const sha = await page.locator('meta[name=build]').getAttribute('content');
const video = page.video();
await ctx.close();
await video.saveAs(`${out}/board-${sha.slice(0, 7)}.webm`);
await video.delete();
await browser.close();
writeFileSync(`${out}/run.json`, JSON.stringify({ sha, events, ackCalls }, null, 2));
console.log('sha', sha);
