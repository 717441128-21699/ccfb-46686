/* 生产构建（vite preview）冒烟：不依赖开发钩子，只验证真实用户路径与渲染。 */
import { chromium } from 'playwright-core';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE = process.env.BASE ?? 'http://127.0.0.1:4173';

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
const errs = [];
page.on('console', (m) => {
  if (m.type() === 'error') errs.push(m.text());
});
page.on('pageerror', (e) => errs.push(e.message));

await page.goto(`${BASE}/#/orders`, { waitUntil: 'networkidle' });
await page.waitForSelector('.data-table tbody tr', { timeout: 20000 });
const rows = await page.locator('.data-table tbody tr').count();

await page.goto(`${BASE}/#/impose`, { waitUntil: 'networkidle' });
await page.waitForSelector('.layout-canvas', { timeout: 20000 });
await page.waitForTimeout(4000); // 初始三策略拼版 + 换纸对比
const tabs = await page.locator('.sheet-tab').count();
const okHint = await page.locator('.hint-ok').count();
const issueRows = await page.locator('.issue-row').count();
const canvasSize = await page.locator('.layout-canvas').evaluate((c) => ({
  w: c.width,
  h: c.height,
  cssW: c.clientWidth,
  cssH: c.clientHeight,
}));
await page.screenshot({ path: 'scripts/shots/08-preview-prod.png' });

await page.goto(`${BASE}/#/print`, { waitUntil: 'networkidle' });
await page.waitForSelector('.sheet-card', { timeout: 20000 });
await page.waitForTimeout(1500);
const cards = await page.locator('.sheet-card').count();
const reconRows = await page.locator('.print-table tbody tr').count();

console.log(
  JSON.stringify({ rows, tabs, okHint, issueRows, canvasSize, cards, reconRows, errs }, null, 2),
);
await browser.close();

const ok = rows === 36 && tabs > 50 && okHint === 1 && issueRows === 0 && cards === tabs && reconRows === 36 && errs.length === 0;
if (!ok) {
  console.error('💥 生产预览冒烟失败');
  process.exit(1);
}
console.log('🎉 生产构建预览冒烟通过');
