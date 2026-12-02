/* 浏览器端到端冒烟：驱动已安装的 Chrome，验证三个页面、Canvas 拖拽标红、换纸重拼、
   订单新增与 localStorage 持久化。运行：node scripts/browser-check.mjs */
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE = process.env.BASE ?? 'http://127.0.0.1:5173';
mkdirSync('scripts/shots', { recursive: true });

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--force-color-profile=srgb'],
});
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
const page = await context.newPage();

const consoleErrors = [];
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(`console.error: ${m.text()}`);
});
page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`));

const results = [];
const check = (cond, msg) => {
  results.push({ ok: !!cond, msg });
  console.log(`${cond ? '✓' : '✗'} ${msg}`);
};

try {
  // —— 1. 订单列表页 ——
  await page.goto(`${BASE}/#/orders`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.data-table tbody tr', { timeout: 15000 });
  await page.waitForTimeout(600);
  const orderRows = await page.locator('.data-table tbody tr').count();
  check(orderRows === 36, `订单列表渲染 36 条示例订单（实际 ${orderRows}）`);
  const statText = await page.locator('.stat-row').innerText();
  check(/36/.test(statText) && /8,?550|8550/.test(statText.replace(/,/g, '')), '统计卡显示订单数与总数量');
  await page.screenshot({ path: 'scripts/shots/01-orders.png', fullPage: false });

  // —— 2. 拼版工作台 ——
  await page.goto(`${BASE}/#/impose`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.layout-canvas', { timeout: 15000 });
  await page.waitForTimeout(3000); // 初始三策略拼版 + 换纸对比计算
  const tabCount = await page.locator('.sheet-tab').count();
  const hintText = (await page.locator('.canvas-hintbar').innerText()).replace(/\s+/g, ' ');
  const issueCount0 = await page.locator('.issue-row').count();
  const state0 = await page.evaluate(() => window.__gang.store.state);
  check(tabCount === state0.plan.sheets.length && tabCount > 50, `印张标签数 ${tabCount} 与方案一致且 >50`);
  check(issueCount0 === 0, `自动拼版第 1 张无规则问题（issue-row=${issueCount0}）`);
  check(/全部规则通过/.test(hintText), `画布底栏显示规则通过：${hintText.slice(-60)}`);
  check(state0.plan.sheets.every((s) => s.placements.length > 0), '每张印张都有小件');
  await page.screenshot({ path: 'scripts/shots/02-impose-auto.png' });

  // —— 3. 真实鼠标拖拽第一个小件 ——
  const sheet0 = state0.plan.sheets[0];
  const p = sheet0.placements[0];
  const paper0 = state0.papers.find((pp) => pp.id === state0.settings.paperId);
  const box = await page.locator('.layout-canvas').boundingBox();
  const PAD_L = 54, PAD_R = 30, PAD_T = 46, PAD_B = 34;
  const aw = box.width - PAD_L - PAD_R;
  const ah = box.height - PAD_T - PAD_B;
  const scale = Math.min(aw / paper0.widthMm, ah / paper0.heightMm);
  const ox = PAD_L + (aw - paper0.widthMm * scale) / 2;
  const oy = PAD_T + (ah - paper0.heightMm * scale) / 2;
  const cx = box.x + ox + (p.x + p.w / 2) * scale;
  const cy = box.y + oy + (p.y + p.h / 2) * scale;
  console.log(`拖拽目标 ${p.orderId} #${p.seq} 出血框(${p.x},${p.y},${p.w}x${p.h}) 屏幕中心(${cx.toFixed(0)},${cy.toFixed(0)})`);
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(cx + 46 * (i / 12), cy + 34 * (i / 12));
    await page.waitForTimeout(18);
  }
  await page.mouse.up();
  await page.waitForTimeout(600);

  const state1 = await page.evaluate(() => window.__gang.store.state);
  const p1 = state1.plan.sheets[0].placements.find((q) => q.id === p.id);
  check(Math.abs(p1.x - p.x) > 5 || Math.abs(p1.y - p.y) > 5, `拖拽确实改变了小件坐标（${p.x},${p.y} → ${p1.x},${p1.y}）`);
  check(state1.plan.manual === true, '方案被标记为 manual（手动调整）');
  const issueAfter = await page.locator('.issue-row').count();
  const badTabs = await page.locator('.sheet-tab-bad').count();
  const selectedBoxText = await page.locator('.selected-box').innerText().catch(() => '');
  check(issueAfter > 0, `拖动后右栏列出违规原因（${issueAfter} 条）`);
  check(badTabs >= 1, `第 1 张标签出现红色问题点（badTabs=${badTabs}）`);
  check(/重叠|咬口|裁切线|对齐|超出/.test(selectedBoxText + (await page.locator('.issue-list').innerText())), '违规说明包含具体原因关键词');
  await page.screenshot({ path: 'scripts/shots/03-drag-red.png' });

  // 键盘微调
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(200);
  const stateK = await page.evaluate(() => window.__gang.store.state);
  const pK = stateK.plan.sheets[0].placements.find((q) => q.id === p.id);
  check(Math.abs(pK.x - p1.x) >= 0.9, `方向键微调生效（x ${p1.x} → ${pK.x}）`);

  // —— 4. 换纸张 → 重新拼 ——
  await page.selectOption('.left-panel select.input', 'p-a3');
  await page.waitForFunction(
    () => window.__gang.store.state.settings.paperId === 'p-a3' && window.__gang.store.state.plan.sheets.length > 200,
    { timeout: 15000 },
  );
  await page.waitForTimeout(800);
  const tabsA3 = await page.locator('.sheet-tab').count();
  const stateA3 = await page.evaluate(() => window.__gang.store.state);
  check(tabsA3 === stateA3.plan.sheets.length && tabsA3 > 200, `切到 A3 后重新拼出 ${tabsA3} 张（>200）`);
  const hintA3 = await page.locator('.canvas-hintbar').innerText();
  check(/全部规则通过/.test(hintA3), 'A3 自动方案同样全部规则通过');
  await page.screenshot({ path: 'scripts/shots/04-a3.png' });

  // 换咬口边
  await page.click('.grip-top');
  await page.waitForFunction(
    () => window.__gang.store.state.settings.gripperSide === 'top',
    { timeout: 5000 },
  );
  await page.waitForTimeout(1200);
  const stateTop = await page.evaluate(() => window.__gang.store.state);
  check(stateTop.settings.gripperSide === 'top' && stateTop.plan.sheets.length > 200, '咬口切到上边并重新拼版');
  await page.screenshot({ path: 'scripts/shots/05-gripper-top.png' });

  // —— 5. 印刷单页 ——
  await page.goto(`${BASE}/#/print`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.sheet-card', { timeout: 15000 });
  await page.waitForTimeout(1200);
  const cards = await page.locator('.sheet-card').count();
  const reconRows = await page.locator('.print-table tbody tr').count();
  const tfootText = await page.locator('.print-table tfoot').innerText().catch(() => '');
  check(cards === stateTop.plan.sheets.length, `印刷单渲染 ${cards} 张印张明细（方案 ${stateTop.plan.sheets.length}）`);
  check(reconRows === stateTop.orders.filter((o) => o.included).length, `数量核对表 ${reconRows} 个订单行`);
  check(/足量/.test(await page.locator('.print-table').innerText()), '核对表显示“✓ 足量”');
  check(/放损/.test(await page.locator('.ticket-summary').innerText()), '汇总区显示放损件数');
  await page.screenshot({ path: 'scripts/shots/06-print-top.png' });

  // —— 6. 新增订单 → 列表更新 + 持久化 ——
  await page.goto(`${BASE}/#/orders`, { waitUntil: 'networkidle' });
  await page.click('button:has-text("新增订单")');
  await page.waitForSelector('.modal', { timeout: 5000 });
  await page.fill('.modal input[placeholder="如 城南香满楼"]', '测试客户有限公司');
  await page.fill('.modal input[placeholder="如 铜版纸名片 90×54"]', '自动化测试名片');
  await page.click('.modal-foot button:has-text("加入订单列表并拼版")');
  await page.waitForFunction(() => window.__gang.store.state.orders.length === 37, { timeout: 10000 });
  await page.waitForTimeout(700); // 等防抖落盘
  const rowsAfter = await page.locator('.data-table tbody tr').count();
  const lsBytes = await page.evaluate(() => (localStorage.getItem('gang-imposition-v1') ?? '').length);
  check(rowsAfter === 37, `新增后列表 37 行（实际 ${rowsAfter}）`);
  check(lsBytes > 100000, `localStorage 已持久化方案（${(lsBytes / 1024).toFixed(0)} KB）`);
  await page.screenshot({ path: 'scripts/shots/07-orders-added.png' });

  // 刷新后数据仍在
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const afterReload = await page.evaluate(() => window.__gang.store.state.orders.length);
  check(afterReload === 37, '刷新页面后新增订单与方案仍在浏览器数据中');
} catch (e) {
  console.error('浏览器脚本异常：', e);
  results.push({ ok: false, msg: `脚本异常: ${e.message}` });
} finally {
  console.log(`\n控制台错误 ${consoleErrors.length} 条:`);
  consoleErrors.slice(0, 15).forEach((e) => console.log('  ', e));
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${failed === 0 ? '🎉 浏览器端到端检查全部通过' : `💥 ${failed}/${results.length} 项失败`}`);
  await browser.close();
  process.exit(failed === 0 && consoleErrors.length === 0 ? 0 : 1);
}
