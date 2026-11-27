// Smoke test of the plan's flows against a board URL, in two time zones/locales (R5).
// Usage: node tests/smoke.mjs <url> [--ack]
import { chromium } from 'playwright';
const [url, flag] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome' });
for (const [locale, timezoneId] of [['de-DE', 'Europe/Berlin'], ['en-NZ', 'Pacific/Auckland'], ['en-US', 'America/New_York']]) {
  const ctx = await browser.newContext({ locale, timezoneId });
  const page = await ctx.newPage();
  page.on('console', (m) => console.log(`  [console ${locale}]`, m.text().replace(/receipt.*$/, 'receipt <masked>')));
  await page.goto(url);
  const loaderSeen = await page.locator('[data-testid="loader"]').count();
  await page.locator('[data-testid="incident-row"]').first().waitFor();
  const loaderAfter = await page.locator('[data-testid="loader"]').count();
  const n0 = await page.locator('[data-testid="incident-row"]').count();
  const top0 = await page.locator('[data-testid="incident-row"]').first().getAttribute('data-id');
  const t = page.locator('time').last();
  console.log(locale, timezoneId, { loaderSeen, loaderAfter, rows: n0, top0,
    meta: await page.locator('meta[name=build]').getAttribute('content'),
    footer: await page.locator('[data-testid=build-sha]').textContent(),
    lastTime: await t.textContent(), lastDatetime: await t.getAttribute('datetime') });
  if (locale === 'de-DE') {
    await page.waitForTimeout(12000);
    const n1 = await page.locator('[data-testid="incident-row"]').count();
    const top1 = await page.locator('[data-testid="incident-row"]').first().getAttribute('data-id');
    console.log('  after 12s:', { rows: n1, top1 });
    if (flag === '--ack') {
      const row = page.locator('[data-testid="incident-row"]').nth(2);
      const id = await row.getAttribute('data-id');
      await row.click();
      await page.locator('[data-testid="panel-ack"]').click();
      await row.locator('[data-testid="acked"]').waitFor();
      await page.waitForTimeout(4500);
      console.log('  acked', id, 'still acked after refresh:', await page.locator(`[data-id="${id}"] [data-testid="acked"]`).count());
    }
  }
  await ctx.close();
}
await browser.close();
