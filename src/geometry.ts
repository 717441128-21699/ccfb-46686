import type { CutLine, Order, PaperSize, Side, Sheet } from './types';

/** 几何容差（mm）：小于此值视为贴合 / 对齐 */
export const EPS = 0.02;
/** 拖动后判定“边缘已对齐裁切线”的容差（mm） */
export const ALIGN_TOL = 0.8;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const r2 = (n: number) => Math.round(n * 100) / 100;

/** 订单含出血的出血框尺寸（未旋转方向） */
export function bleedBox(order: Order): { w: number; h: number } {
  return { w: order.widthMm + order.bleedMm * 2, h: order.heightMm + order.bleedMm * 2 };
}

/** 咬口留白区域（纸张坐标系） */
export function gripperRect(paper: PaperSize, side: Side): Rect {
  const g = paper.gripperMm;
  switch (side) {
    case 'top':
      return { x: 0, y: 0, w: paper.widthMm, h: g };
    case 'bottom':
      return { x: 0, y: paper.heightMm - g, w: paper.widthMm, h: g };
    case 'left':
      return { x: 0, y: 0, w: g, h: paper.heightMm };
    case 'right':
      return { x: paper.widthMm - g, y: 0, w: g, h: paper.heightMm };
  }
}

/** 网格（排版区）原点与可用宽高：网格整体落在咬口之外 */
export function contentFrame(paper: PaperSize, side: Side) {
  const g = paper.gripperMm;
  const originX = side === 'left' ? g : 0;
  const originY = side === 'top' ? g : 0;
  const availW = paper.widthMm - (side === 'left' || side === 'right' ? g : 0);
  const availH = paper.heightMm - (side === 'top' || side === 'bottom' ? g : 0);
  return { originX, originY, availW, availH };
}

/** 两个矩形是否有“正面积”重叠（边贴合不算重叠） */
export function overlapArea(a: Rect, b: Rect): number {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (ox > EPS && oy > EPS) return ox * oy;
  return 0;
}

export function rectInside(r: Rect, bounds: Rect): boolean {
  return (
    r.x >= bounds.x - EPS &&
    r.y >= bounds.y - EPS &&
    r.x + r.w <= bounds.x + bounds.w + EPS &&
    r.y + r.h <= bounds.y + bounds.h + EPS
  );
}

/** 把值吸附到目标集合，返回吸附后的值与最近目标（无吸附则原值） */
export function snapValue(
  raw: number,
  targets: number[],
  threshold: number,
): { value: number; target: number | null } {
  let best: number | null = null;
  let bestDist = threshold;
  for (const t of targets) {
    const d = Math.abs(raw - t);
    if (d <= bestDist) {
      bestDist = d;
      best = t;
    }
  }
  return best === null ? { value: raw, target: null } : { value: best, target: best };
}

// —————————————————————————— 规则校验 ——————————————————————————

export type IssueKind =
  | 'overlap'
  | 'gripper'
  | 'out-of-paper'
  | 'cut-cross'
  | 'cut-align'
  | 'rotation';

export interface PlacementIssue {
  placementId: string;
  kind: IssueKind;
  /** 面向用户的中文原因说明 */
  message: string;
}

export interface LineIssue {
  lineId: string;
  message: string;
}

export interface SheetValidation {
  issues: PlacementIssue[];
  byPlacement: Record<string, PlacementIssue[]>;
  lineIssues: LineIssue[];
  errorCount: number;
  valid: boolean;
}

const SIDE_CN: Record<Side, string> = {
  top: '上边',
  bottom: '下边',
  left: '左边',
  right: '右边',
};

function addIssue(map: Record<string, PlacementIssue[]>, issue: PlacementIssue) {
  (map[issue.placementId] ??= []).push(issue);
}

/**
 * 校验一张印张的全部规则：
 *  1. 任意两个小件（含出血框）不得重叠；
 *  2. 咬口留白区内不得放置任何小件；
 *  3. 裁切线必须是贯通整纸的直线（数据模型保证，这里校验位置合法）；
 *     且每个小件的四条边都要落在某条通长裁切线 / 纸边上，
 *     裁切线不得从任何小件内部穿过 —— 保证“一刀一刀切到底”；
 *  4. 不允许旋转的订单不得旋转；
 *  5. 小件不得超出纸张。
 */
export function validateSheet(
  sheet: Sheet,
  paper: PaperSize,
  side: Side,
  ordersById: Map<string, Order>,
): SheetValidation {
  const byPlacement: Record<string, PlacementIssue[]> = {};
  const issues: PlacementIssue[] = [];
  const lineIssues: LineIssue[] = [];

  const push = (issue: PlacementIssue) => {
    issues.push(issue);
    addIssue(byPlacement, issue);
  };

  const grip = gripperRect(paper, side);

  // 裁切线自身合法性（通长线：axis 决定它横跨整张纸，位置必须在纸内）
  for (const line of sheet.cutLines) {
    const span = line.axis === 'v' ? paper.widthMm : paper.heightMm;
    if (!Number.isFinite(line.pos) || line.pos < -EPS || line.pos > span + EPS) {
      lineIssues.push({ lineId: line.id, message: `裁切线位置 ${r2(line.pos)}mm 超出纸张范围` });
    }
  }

  // 单件级检查
  for (const p of sheet.placements) {
    const order = ordersById.get(p.orderId);
    const code = order?.code ?? p.orderId;
    const rect: Rect = { x: p.x, y: p.y, w: p.w, h: p.h };

    // 5) 超出纸张
    if (
      p.x < -EPS ||
      p.y < -EPS ||
      p.x + p.w > paper.widthMm + EPS ||
      p.y + p.h > paper.heightMm + EPS
    ) {
      push({
        placementId: p.id,
        kind: 'out-of-paper',
        message: `【${code}】小件出血框超出纸张边界（右/下沿 ${r2(p.x + p.w)}×${r2(p.y + p.h)}mm，纸 ${paper.widthMm}×${paper.heightMm}mm）`,
      });
    }

    // 2) 进入咬口区
    if (overlapArea(rect, grip) > 0) {
      push({
        placementId: p.id,
        kind: 'gripper',
        message: `【${code}】压入了${SIDE_CN[side]}咬口留白区（咬口宽 ${paper.gripperMm}mm），机器夹爪会夹住并报废`,
      });
    }

    // 4) 旋转权限
    if (p.rotated && order && !order.rotateAllowed) {
      push({
        placementId: p.id,
        kind: 'rotation',
        message: `【${code}】该订单方向固定、不允许旋转 90°，当前被转置了`,
      });
    }

    // 3a) 裁切线从件内穿过
    for (const line of sheet.cutLines) {
      if (line.axis === 'v') {
        if (line.pos > p.x + EPS && line.pos < p.x + p.w - EPS) {
          push({
            placementId: p.id,
            kind: 'cut-cross',
            message: `【${code}】竖裁切线 x=${r2(line.pos)}mm 从该小件内部穿过，下刀会把成品裁坏`,
          });
        }
      } else {
        if (line.pos > p.y + EPS && line.pos < p.y + p.h - EPS) {
          push({
            placementId: p.id,
            kind: 'cut-cross',
            message: `【${code}】横裁切线 y=${r2(line.pos)}mm 从该小件内部穿过，下刀会把成品裁坏`,
          });
        }
      }
    }

    // 3b) 四条边必须对齐通长裁切线或纸边（否则无法用通长刀一次裁出）
    const vLines = sheet.cutLines.filter((l) => l.axis === 'v').map((l) => l.pos);
    const hLines = sheet.cutLines.filter((l) => l.axis === 'h').map((l) => l.pos);
    const edgeOk = (edge: number, lines: number[], paperEdgeA: number, paperEdgeB: number) =>
      Math.abs(edge - paperEdgeA) <= ALIGN_TOL ||
      Math.abs(edge - paperEdgeB) <= ALIGN_TOL ||
      lines.some((lp) => Math.abs(lp - edge) <= ALIGN_TOL);

    const missing: string[] = [];
    if (!edgeOk(p.x, vLines, 0, paper.widthMm)) missing.push('左边');
    if (!edgeOk(p.x + p.w, vLines, 0, paper.widthMm)) missing.push('右边');
    if (!edgeOk(p.y, hLines, 0, paper.heightMm)) missing.push('上边');
    if (!edgeOk(p.y + p.h, hLines, 0, paper.heightMm)) missing.push('下边');
    if (missing.length > 0) {
      push({
        placementId: p.id,
        kind: 'cut-align',
        message: `【${code}】${missing.join('、')}没有对齐任何通长裁切线或纸边（差位 >${ALIGN_TOL}mm），现有刀路无法一刀切出该件`,
      });
    }
  }

  // 1) 两两重叠（含出血框）
  const ps = sheet.placements;
  for (let i = 0; i < ps.length; i++) {
    for (let j = i + 1; j < ps.length; j++) {
      const a = ps[i];
      const b = ps[j];
      const area = overlapArea(
        { x: a.x, y: a.y, w: a.w, h: a.h },
        { x: b.x, y: b.y, w: b.w, h: b.h },
      );
      if (area > 0) {
        const ca = ordersById.get(a.orderId)?.code ?? a.orderId;
        const cb = ordersById.get(b.orderId)?.code ?? b.orderId;
        const detail = `重叠面积约 ${r2(area)} mm²`;
        push({
          placementId: a.id,
          kind: 'overlap',
          message: `【${ca}】与【${cb}】的出血框重叠（${detail}），拼版会叠印/裁重`,
        });
        push({
          placementId: b.id,
          kind: 'overlap',
          message: `【${cb}】与【${ca}】的出血框重叠（${detail}），拼版会叠印/裁重`,
        });
      }
    }
  }

  const errorCount = issues.length + lineIssues.length;
  return { issues, byPlacement, lineIssues, errorCount, valid: errorCount === 0 };
}

/** 方案签名：输入变化即应重新自动拼版 */
export function planSignature(
  orders: Order[],
  settings: { paperId: string; gripperSide: Side; wasteRate: number },
): string {
  const o = orders
    .map(
      (x) =>
        `${x.id}:${x.included ? 1 : 0}:${x.widthMm}x${x.heightMm}:${x.quantity}:${x.bleedMm}:${
          x.rotateAllowed ? 1 : 0
        }`,
    )
    .join('|');
  return `${settings.paperId}|${settings.gripperSide}|${settings.wasteRate}|${o}`;
}

/** 生成一个短 id */
let idCounter = 0;
export function uid(prefix = 'id'): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

/** 由网格列宽/行高生成通长裁切线（含网格外沿与咬口分界） */
export function buildCutLines(
  colWidths: number[],
  rowHeights: number[],
  originX: number,
  originY: number,
  paper: PaperSize,
): CutLine[] {
  const lines: CutLine[] = [];
  let x = originX;
  const xs: number[] = [x];
  for (const w of colWidths) {
    x = r2(x + w);
    xs.push(x);
  }
  let y = originY;
  const ys: number[] = [y];
  for (const h of rowHeights) {
    y = r2(y + h);
    ys.push(y);
  }
  for (const px of xs) {
    if (px > EPS && px < paper.widthMm - EPS) {
      lines.push({ id: uid('cl'), axis: 'v', pos: r2(px), kind: 'auto' });
    }
  }
  for (const py of ys) {
    if (py > EPS && py < paper.heightMm - EPS) {
      lines.push({ id: uid('cl'), axis: 'h', pos: r2(py), kind: 'auto' });
    }
  }
  return lines;
}
