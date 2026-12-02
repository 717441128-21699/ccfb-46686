import type { Order, PaperSize, Plan, PlanSettings, Placement, Sheet, Side } from './types';
import { bleedBox, buildCutLines, contentFrame, planSignature, r2, uid } from './geometry';

/**
 * 自动拼版引擎。
 *
 * 采用「全局通长网格」模型：每张纸维护一组列宽 colWidths 与行高 rowHeights，
 * 网格单元 (c,r) 的尺寸恰为 colWidths[c] × rowHeights[r]；
 * 每个小件（含出血）恰好放进一个同尺寸单元，因此：
 *   - 任意两件的出血框不可能重叠（不同单元 / 同单元唯一占用）；
 *   - 所有列/行分界线都是从纸边直通另一边的裁切线；
 *   - 小件四边必落在裁切线或纸边上，满足“一刀切到底”。
 * 不同尺寸的订单通过“追加同宽列 / 同高行”成块排入，
 * 新列与已有行、新行与已有列交叉出的同尺寸单元会被后续订单复用。
 */

type SortMode = 'largest' | 'area' | 'code';

interface Builder {
  paper: PaperSize;
  side: Side;
  cols: number[];
  rows: number[];
  /** 已占用单元 key `${c},${r}` */
  occ: Set<string>;
  placements: Placement[];
  ox: number;
  oy: number;
  availW: number;
  availH: number;
}

interface Orientation {
  w: number;
  h: number;
  rotated: boolean;
}

interface Alloc {
  w: number;
  h: number;
  /** 需追加的同宽列数 / 同高行数 */
  addCols: number;
  addRows: number;
  /** 本轮可放入的件数 */
  take: number;
  /** 网格增长长度（评分用） */
  growth: number;
}

interface PackRun {
  sheets: Sheet[];
  warnings: string[];
  utilization: number;
}

const approx = (a: number, b: number) => Math.abs(a - b) < 0.01;
const keyOf = (c: number, r: number) => `${c},${r}`;

function makeBuilder(paper: PaperSize, side: Side): Builder {
  const f = contentFrame(paper, side);
  return {
    paper,
    side,
    cols: [],
    rows: [],
    occ: new Set(),
    placements: [],
    ox: f.originX,
    oy: f.originY,
    availW: f.availW,
    availH: f.availH,
  };
}

const gridW = (b: Builder) => b.cols.reduce((s, w) => s + w, 0);
const gridH = (b: Builder) => b.rows.reduce((s, h) => s + h, 0);

function cellX(b: Builder, c: number): number {
  let x = b.ox;
  for (let i = 0; i < c; i++) x += b.cols[i];
  return r2(x);
}
function cellY(b: Builder, r: number): number {
  let y = b.oy;
  for (let i = 0; i < r; i++) y += b.rows[i];
  return r2(y);
}

function orientationsOf(o: Order): Orientation[] {
  const { w, h } = bleedBox(o);
  const normal: Orientation = { w, h, rotated: false };
  if (!o.rotateAllowed) return [normal]; // 规则：不允许转的订单只有一个方向
  return [normal, { w: h, h: w, rotated: true }];
}

/**
 * 评估在某张已建网格的印张上，为尺寸 w×h 的一批件分配空间的最佳追加方案。
 * count = 本订单在该印张上希望放入的剩余件数。
 * 追加 a 个同宽列、b 个同高行后，w×h 匹配单元总数为 (Cw+a)(Rh+b)。
 * 对每个可行的 a 直接解析出最小 b，取增长代价最小的方案（O(列数)）。
 */
function evaluate(b: Builder, w: number, h: number, count: number, relax = false): Alloc {
  const colCount = b.cols.filter((c) => approx(c, w)).length;
  const rowCount = b.rows.filter((r) => approx(r, h)).length;

  let occMatch = 0;
  b.occ.forEach((k) => {
    const [c, r] = k.split(',').map(Number);
    if (approx(b.cols[c], w) && approx(b.rows[r], h)) occMatch += 1;
  });

  const freeExisting = Math.max(0, colCount * rowCount - occMatch);
  if (count <= freeExisting) {
    return { w, h, addCols: 0, addRows: 0, take: count, growth: 0 };
  }

  const gw = gridW(b);
  const gh = gridH(b);
  // relax 用于空印张且件大于可印区的极端情况：允许网格超出纸面，交给校验标红
  const maxAddCols = relax ? 9999 : Math.max(0, Math.floor((b.availW - gw + 1e-6) / w));
  const maxAddRows = relax ? 9999 : Math.max(0, Math.floor((b.availH - gh + 1e-6) / h));

  // 需要的匹配单元总数 = 已占用的同尺寸单元 + 本轮要放的件
  const requiredCells = occMatch + count;
  let best: { addCols: number; addRows: number; score: number } | null = null;

  for (let a = 0; a <= maxAddCols; a++) {
    const denom = colCount + a;
    if (denom === 0) continue; // 既无同宽旧列也不追加新列，不可能产生 w 宽单元
    const bNeeded = Math.max(0, Math.ceil(requiredCells / denom - rowCount - 1e-9));
    if (bNeeded > maxAddRows) continue;
    const growth = a * w + bNeeded * h;
    const balance =
      Math.abs((gw + a * w) / b.availW - (gh + bNeeded * h) / b.availH) * 50;
    const score = growth + balance + (a + bNeeded) * 0.01;
    if (!best || score < best.score) best = { addCols: a, addRows: bNeeded, score };
  }

  if (best) {
    return {
      w,
      h,
      addCols: best.addCols,
      addRows: best.addRows,
      take: count,
      growth: best.addCols * w + best.addRows * h,
    };
  }

  // 一张纸塞不下整批：按最大块追加，能放多少放多少
  const a = maxAddCols;
  const rr = maxAddRows;
  const slots = (colCount + a) * (rowCount + rr) - occMatch;
  return {
    w,
    h,
    addCols: a,
    addRows: rr,
    take: Math.max(0, Math.min(count, slots)),
    growth: a * w + rr * h,
  };
}

/** 真正把分配方案落到 Builder：追加网格行列、占用单元、生成 Placement */
function commit(
  b: Builder,
  order: Order,
  alloc: Alloc,
  rotated: boolean,
  seqBase: number,
): Placement[] {
  for (let i = 0; i < alloc.addCols; i++) b.cols.push(r2(alloc.w));
  for (let i = 0; i < alloc.addRows; i++) b.rows.push(r2(alloc.h));

  const candidates: { c: number; r: number }[] = [];
  for (let c = 0; c < b.cols.length; c++) {
    if (!approx(b.cols[c], alloc.w)) continue;
    for (let r = 0; r < b.rows.length; r++) {
      if (!approx(b.rows[r], alloc.h)) continue;
      if (!b.occ.has(keyOf(c, r))) candidates.push({ c, r });
    }
  }

  const made: Placement[] = [];
  const n = Math.min(alloc.take, candidates.length);
  for (let i = 0; i < n; i++) {
    const { c, r } = candidates[i];
    b.occ.add(keyOf(c, r));
    const seq = seqBase + i + 1;
    made.push({
      id: uid('p'),
      orderId: order.id,
      seq,
      waste: seq > order.quantity,
      rotated,
      x: cellX(b, c),
      y: cellY(b, r),
      w: b.cols[c],
      h: b.rows[r],
    });
  }
  b.placements.push(...made);
  return made;
}

function sortOrders(orders: Order[], mode: SortMode): Order[] {
  const arr = [...orders];
  if (mode === 'code') return arr;
  const box = new Map(orders.map((o) => [o.id, bleedBox(o)]));
  arr.sort((a, b) => {
    const ba = box.get(a.id)!;
    const bb = box.get(b.id)!;
    if (mode === 'area') return bb.w * bb.h - ba.w * ba.h || bb.w - ba.w;
    return Math.max(bb.w, bb.h) - Math.max(ba.w, ba.h) || bb.w * bb.h - ba.w * ba.h;
  });
  return arr;
}

export function packOnce(
  orders: Order[],
  paper: PaperSize,
  side: Side,
  wasteRate: number,
  mode: SortMode,
): PackRun {
  const included = orders.filter((o) => o.included);
  const sorted = sortOrders(included, mode);
  const builders: Builder[] = [];
  const warnings: string[] = [];

  for (const order of sorted) {
    const extra = Math.ceil(order.quantity * wasteRate);
    const need = order.quantity + extra;
    let cursor = 0;
    let remaining = need;
    let guard = 0;

    while (remaining > 0) {
      guard += 1;
      if (guard > need + 10) {
        warnings.push(`订单 ${order.code} 排版循环异常，已中止该订单剩余 ${remaining} 件`);
        break;
      }

      // 在所有已有印张中挑选“最能装、增长最小”的 (印张, 方向, 分配)
      let choice: { b: Builder; alloc: Alloc; rotated: boolean; rank: number } | null = null;
      for (const b of builders) {
        for (const ori of orientationsOf(order)) {
          const alloc = evaluate(b, ori.w, ori.h, remaining);
          if (alloc.take <= 0) continue;
          const finishes = alloc.take >= remaining ? 0 : 10000;
          const rank = -alloc.take * 100000 + finishes + alloc.growth * 10 + alloc.addCols + alloc.addRows;
          if (!choice || rank < choice.rank) {
            choice = { b, alloc, rotated: ori.rotated, rank };
          }
        }
      }

      if (!choice) {
        // 所有现有印张都放不下：开一张新纸。
        // 先用“受纸张边界约束”的评估选方向并尽量装满（大块追加 → 本张放满后由下一轮再开新纸）。
        const b = makeBuilder(paper, side);
        builders.push(b);
        let best: { alloc: Alloc; rotated: boolean } | null = null;
        for (const ori of orientationsOf(order)) {
          const alloc = evaluate(b, ori.w, ori.h, remaining, false);
          if (
            !best ||
            alloc.take > best.alloc.take ||
            (alloc.take === best.alloc.take && alloc.growth < best.alloc.growth)
          ) {
            best = { alloc, rotated: ori.rotated };
          }
        }
        // 两个方向在空纸上都一个件也放不进 → 单件确实超过可印区域：
        // 放宽边界强制排下（版面会被校验标红并给出警告），保证数量账不丢、循环可推进。
        if (!best || best.alloc.take === 0) {
          let forced: { alloc: Alloc; rotated: boolean } | null = null;
          for (const ori of orientationsOf(order)) {
            const alloc = evaluate(b, ori.w, ori.h, remaining, true);
            if (!forced || alloc.take > forced.alloc.take) forced = { alloc, rotated: ori.rotated };
          }
          warnings.push(
            `订单 ${order.code} 的单件含出血 ${bleedBox(order).w}×${bleedBox(order).h}mm，` +
              `在 ${paper.name}（可印区约 ${Math.round(
                paper.widthMm - (side === 'left' || side === 'right' ? paper.gripperMm : 0),
              )}×${Math.round(
                paper.heightMm - (side === 'top' || side === 'bottom' ? paper.gripperMm : 0),
              )}mm）上无法排列，请换更大的纸张`,
          );
          if (!forced || forced.alloc.take === 0) {
            warnings.push(`订单 ${order.code} 无法排入任何纸张`);
            break;
          }
          best = forced;
        }
        choice = { b, alloc: best.alloc, rotated: best.rotated, rank: 0 };
      }

      const made = commit(choice.b, order, choice.alloc, choice.rotated, cursor);
      if (made.length === 0) {
        warnings.push(`订单 ${order.code} 有 ${remaining} 件未能排入版面`);
        break;
      }
      cursor += made.length;
      remaining -= made.length;
    }
  }

  const sheets: Sheet[] = builders
    .filter((b) => b.placements.length > 0)
    .map((b, i) => ({
      id: uid('sheet'),
      paperId: paper.id,
      index: i + 1,
      placements: b.placements,
      cutLines: buildCutLines(b.cols, b.rows, b.ox, b.oy, paper),
      colWidths: b.cols.map(r2),
      rowHeights: b.rows.map(r2),
      originX: b.ox,
      originY: b.oy,
    }));

  const placedArea = sheets.reduce(
    (sum, s) => sum + s.placements.reduce((a, p) => a + p.w * p.h, 0),
    0,
  );
  const utilization = sheets.length > 0 ? placedArea / (sheets.length * paper.widthMm * paper.heightMm) : 0;

  return { sheets, warnings, utilization };
}

const STRATEGIES: { name: string; mode: SortMode }[] = [
  { name: '大件优先（最长边降序）', mode: 'largest' },
  { name: '面积优先（占面降序）', mode: 'area' },
  { name: '按订单清单顺序', mode: 'code' },
];

/** 跑三种排序策略，选印张最少（并列取利用率最高）的方案 */
export function buildAutoPlan(args: {
  orders: Order[];
  papers: PaperSize[];
  settings: PlanSettings;
}): Plan {
  const { orders, papers, settings } = args;
  const paper = papers.find((p) => p.id === settings.paperId) ?? papers[0];
  const runs = STRATEGIES.map((s) => ({
    name: s.name,
    run: packOnce(orders, paper, settings.gripperSide, settings.wasteRate, s.mode),
  }));
  runs.sort(
    (a, b) =>
      a.run.sheets.length - b.run.sheets.length || b.run.utilization - a.run.utilization,
  );
  const best = runs[0];
  return {
    signature: planSignature(orders, settings),
    settings: { ...settings },
    sheets: best.run.sheets,
    createdAt: Date.now(),
    manual: false,
    warnings: best.run.warnings,
    meta: {
      strategies: runs.map((r) => ({
        name: r.name,
        sheets: r.run.sheets.length,
        utilization: r.run.utilization,
      })),
      chosenStrategy: best.name,
    },
  };
}

/** 仅用于“换纸对比”：对每种纸张跑一次面积优先策略，返回张数与利用率 */
export function comparePapers(
  orders: Order[],
  papers: PaperSize[],
  settings: Pick<PlanSettings, 'gripperSide' | 'wasteRate'>,
): { paperId: string; paperName: string; sheets: number; utilization: number; placements: number }[] {
  return papers.map((p) => {
    const run = packOnce(orders, p, settings.gripperSide, settings.wasteRate, 'area');
    return {
      paperId: p.id,
      paperName: p.name,
      sheets: run.sheets.length,
      utilization: run.utilization,
      placements: run.sheets.reduce((n, s) => n + s.placements.length, 0),
    };
  });
}

// —————————————————————————— 方案统计（印刷单 / 数量核对） ——————————————————————————

export interface OrderAgg {
  order: Order;
  /** 实际拼出的总件数（含放损） */
  placed: number;
  /** 其中对应订单数量的正品数（seq<=quantity） */
  genuine: number;
  /** 放损件数 */
  waste: number;
  /** 数量缺口（手动删改等异常情况下可能 >0） */
  shortage: number;
  sheetIndexes: number[];
  perSheet: { sheetIndex: number; count: number; waste: number }[];
}

export function aggregateByOrder(plan: Plan, orders: Order[]): OrderAgg[] {
  const map = new Map<string, OrderAgg>();
  for (const o of orders) {
    if (!o.included) continue;
    map.set(o.id, {
      order: o,
      placed: 0,
      genuine: 0,
      waste: 0,
      shortage: 0,
      sheetIndexes: [],
      perSheet: [],
    });
  }
  for (const sheet of plan.sheets) {
    const perOrder = new Map<string, { count: number; waste: number }>();
    for (const p of sheet.placements) {
      const e = perOrder.get(p.orderId) ?? { count: 0, waste: 0 };
      e.count += 1;
      if (p.waste) e.waste += 1;
      perOrder.set(p.orderId, e);
    }
    for (const [oid, e] of perOrder) {
      const agg = map.get(oid);
      if (!agg) continue;
      agg.placed += e.count;
      agg.waste += e.waste;
      agg.genuine = agg.placed - agg.waste;
      agg.perSheet.push({ sheetIndex: sheet.index, count: e.count, waste: e.waste });
      if (!agg.sheetIndexes.includes(sheet.index)) agg.sheetIndexes.push(sheet.index);
    }
  }
  for (const agg of map.values()) {
    agg.shortage = Math.max(0, agg.order.quantity - agg.genuine);
  }
  return [...map.values()];
}

export function planTotals(plan: Plan) {
  const placements = plan.sheets.reduce((n, s) => n + s.placements.length, 0);
  const waste = plan.sheets.reduce(
    (n, s) => n + s.placements.filter((p) => p.waste).length,
    0,
  );
  const cutLines = plan.sheets.reduce((n, s) => n + s.cutLines.length, 0);
  return { sheets: plan.sheets.length, placements, waste, cutLines };
}
