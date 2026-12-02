/* 核心引擎冒烟测试：esbuild 打包后由 node 运行（不依赖浏览器）。 */
import { SEED_ORDERS, SEED_PAPERS, DEFAULT_SETTINGS } from '../src/seed';
import { buildAutoPlan, comparePapers, aggregateByOrder, packOnce } from '../src/planner';
import { validateSheet } from '../src/geometry';
import type { Side, Sheet } from '../src/types';

const orders = SEED_ORDERS.map((o) => ({ ...o }));
const papers = SEED_PAPERS.map((p) => ({ ...p }));
const ordersById = new Map(orders.map((o) => [o.id, o]));

let failures = 0;
const check = (cond: boolean, msg: string) => {
  if (!cond) {
    failures += 1;
    console.error(`  ✗ FAIL: ${msg}`);
  } else {
    console.log(`  ✓ ${msg}`);
  }
};

const t0 = Date.now();
const defaultPlan = buildAutoPlan({ orders, papers, settings: DEFAULT_SETTINGS });
console.log(
  `默认方案 buildAutoPlan 耗时 ${Date.now() - t0}ms：${defaultPlan.sheets.length} 张，策略=${defaultPlan.meta.chosenStrategy}`,
);
console.log('策略对比：', defaultPlan.meta.strategies.map((s) => `${s.name}=${s.sheets}张`).join(' / '));

// 1) 默认方案每张纸必须通过全部规则
let bad = 0;
for (const s of defaultPlan.sheets) {
  const v = validateSheet(s, papers[0], DEFAULT_SETTINGS.gripperSide, ordersById);
  if (!v.valid) {
    bad += 1;
    if (bad <= 3) {
      console.error(`  [默认 sheet ${s.index}] ${v.errorCount} 问题:`);
      v.issues.slice(0, 10).forEach((i) => console.error(`    - ${i.message}`));
    }
  }
}
check(bad === 0, `默认方案 ${defaultPlan.sheets.length} 张全部通过规则校验（问题印张 ${bad}）`);

// 2) 数量 / 放损 / 旋转
const aggs = aggregateByOrder(defaultPlan, orders);
check(
  aggs.every((a) => a.genuine >= a.order.quantity),
  '每个订单正品实拼数 >= 订单数量',
);
check(
  aggs.every((a) => a.waste === Math.ceil(a.order.quantity * DEFAULT_SETTINGS.wasteRate)),
  '每个订单放损数 = ceil(数量 × 5%)',
);
check(
  defaultPlan.sheets
    .flatMap((s) => s.placements)
    .every((p) => !p.rotated || ordersById.get(p.orderId)!.rotateAllowed),
  '不可旋转订单零旋转',
);
const totalPlaced = defaultPlan.sheets.reduce((n, s) => n + s.placements.length, 0);
const totalExpected = orders
  .filter((o) => o.included)
  .reduce((n, o) => n + o.quantity + Math.ceil(o.quantity * DEFAULT_SETTINGS.wasteRate), 0);
check(totalPlaced === totalExpected, `拼件总数 ${totalPlaced} == 需求总数 ${totalExpected}`);

// 3) 全部纸张 × 全部咬口边：单策略拼版 + 逐张校验
const sides: Side[] = ['top', 'bottom', 'left', 'right'];
for (const paper of papers) {
  for (const side of sides) {
    const t = Date.now();
    const run = packOnce(orders, paper, side, 0.05, 'area');
    let badSheets = 0;
    for (const s of run.sheets) {
      const v = validateSheet(s, paper, side, ordersById);
      if (!v.valid) {
        badSheets += 1;
        if (badSheets <= 1) {
          console.error(`  [${paper.name}/${side} sheet ${s.index}]`);
          v.issues.slice(0, 6).forEach((i) => console.error(`    - ${i.message}`));
        }
      }
    }
    console.log(
      `  ${paper.name.padEnd(22)} ${side.padEnd(6)} ${String(run.sheets.length).padStart(4)} 张 ` +
        `利用率 ${(run.utilization * 100).toFixed(1).padStart(5)}% 校验问题张=${badSheets} 耗时 ${Date.now() - t}ms`,
    );
    check(badSheets === 0, `规则全通过：${paper.name}/${side}`);
    check(run.warnings.length === 0, `无超界警告：${paper.name}/${side}（${run.warnings.join(';')}）`);
  }
}

// 4) 换纸对比
const stats = comparePapers(orders, papers, { gripperSide: 'bottom', wasteRate: 0.05 });
console.log('\n换纸对比（bottom 咬口）:');
stats.forEach((s) => console.log(`  ${s.paperName}: ${s.sheets} 张 / 利用率 ${(s.utilization * 100).toFixed(1)}%`));
check(stats.every((s) => s.sheets > 0), '7 种纸张对比均有结果');

// 5) 手动拖动破坏规则 → 必须检出
const sheet0 = defaultPlan.sheets[0];
const p0 = sheet0.placements[0];
const moved: Sheet = {
  ...sheet0,
  placements: sheet0.placements.map((p) => (p.id === p0.id ? { ...p, x: p.x + 37, y: p.y + 23 } : p)),
};
const vMove = validateSheet(moved, papers[0], 'bottom', ordersById);
check((vMove.byPlacement[p0.id]?.length ?? 0) > 0, '拖动离开网格后该件被标红并给出原因');

const intoGrip: Sheet = {
  ...sheet0,
  placements: sheet0.placements.map((p) =>
    p.id === p0.id ? { ...p, y: papers[0].heightMm - papers[0].gripperMm + 2 } : p,
  ),
};
const vGrip = validateSheet(intoGrip, papers[0], 'bottom', ordersById);
check((vGrip.byPlacement[p0.id] ?? []).some((i) => i.kind === 'gripper'), '拖入咬口区报 gripper');

// 重叠检测：把一件直接叠到另一件上
const p1 = sheet0.placements[1] ?? sheet0.placements[0];
const overlap: Sheet = {
  ...sheet0,
  placements: sheet0.placements.map((p) => (p.id === p0.id ? { ...p, x: p1.x, y: p1.y } : p)),
};
const vOverlap = validateSheet(overlap, papers[0], 'bottom', ordersById);
check(
  (vOverlap.byPlacement[p0.id] ?? []).some((i) => i.kind === 'overlap'),
  '两件出血框重叠报 overlap',
);

// 旋转权限：把固定方向订单强制旋转 → rotation 违规
const fixed = defaultPlan.sheets
  .flatMap((s) => s.placements)
  .find((p) => !ordersById.get(p.orderId)!.rotateAllowed);
if (fixed) {
  const targetSheet = defaultPlan.sheets.find((s) => s.placements.some((p) => p.id === fixed.id))!;
  const badRot: Sheet = {
    ...targetSheet,
    placements: targetSheet.placements.map((p) =>
      p.id === fixed.id ? { ...p, rotated: true, w: p.h, h: p.w } : p,
    ),
  };
  const vRot = validateSheet(badRot, papers.find((pp) => pp.id === defaultPlan.settings.paperId)!, 'bottom', ordersById);
  check((vRot.byPlacement[fixed.id] ?? []).some((i) => i.kind === 'rotation'), '固定方向订单被旋转时报 rotation');
}

console.log(`\n总耗时 ${Date.now() - t0}ms`);
console.log(failures === 0 ? '🎉 全部冒烟检查通过' : `💥 ${failures} 项检查失败`);
process.exit(failures === 0 ? 0 : 1);
