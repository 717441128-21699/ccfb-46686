import { useEffect, useRef, useState } from 'react';
import type { Order, PaperSize, Sheet, CutLine } from '../types';
import { CATEGORY_COLORS } from '../seed';
import type { SheetValidation } from '../geometry';
import { r2, snapValue } from '../geometry';

export type Selection = { kind: 'placement'; id: string } | { kind: 'line'; id: string };

interface Props {
  paper: PaperSize;
  side: 'top' | 'bottom' | 'left' | 'right';
  sheet: Sheet;
  ordersById: Map<string, Order>;
  validation: SheetValidation;
  selected: Selection | null;
  onSelect: (s: Selection | null) => void;
  onMovePlacement: (sheetId: string, placementId: string, x: number, y: number) => void;
  onMoveLine: (sheetId: string, lineId: string, pos: number) => void;
}

interface View {
  scale: number;
  ox: number;
  oy: number;
  pw: number;
  ph: number;
  cssW: number;
  cssH: number;
}

interface DragState {
  mode: 'place' | 'line';
  id: string;
  /** place: 指针相对小件左上角的 mm 偏移；line: 轴 */
  grabX?: number;
  grabY?: number;
  axis?: 'h' | 'v';
  guides: { axis: 'h' | 'v'; pos: number }[];
}

const PAD_L = 54;
const PAD_R = 30;
const PAD_T = 46;
const PAD_B = 34;
const SNAP_PX = 8;

let hatchPattern: CanvasPattern | null = null;
function getHatch(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (hatchPattern) return hatchPattern;
  const c = document.createElement('canvas');
  c.width = 10;
  c.height = 10;
  const g = c.getContext('2d');
  if (!g) return null;
  g.strokeStyle = 'rgba(180, 83, 9, 0.55)';
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(-2, 12);
  g.lineTo(12, -2);
  g.moveTo(4, 14);
  g.lineTo(14, 4);
  g.stroke();
  hatchPattern = ctx.createPattern(c, 'repeat');
  return hatchPattern;
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (maxW <= 4) return '';
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t}…`;
}

export default function LayoutCanvas(props: Props) {
  const { paper, side, sheet, ordersById, validation, selected } = props;
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [redrawTick, setRedrawTick] = useState(0);
  const viewRef = useRef<View | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  // 容器尺寸自适应
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0].contentRect;
      setSize({ w: Math.max(320, r.width), h: Math.max(360, r.height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const computeView = (cssW: number, cssH: number): View => {
    const aw = cssW - PAD_L - PAD_R;
    const ah = cssH - PAD_T - PAD_B;
    const scale = Math.min(aw / paper.widthMm, ah / paper.heightMm);
    const pw = paper.widthMm * scale;
    const ph = paper.heightMm * scale;
    const ox = PAD_L + (aw - pw) / 2;
    const oy = PAD_T + (ah - ph) / 2;
    return { scale, ox, oy, pw, ph, cssW, cssH };
  };

  // ———————————————— 绘制 ————————————————
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(size.w * dpr);
    canvas.height = Math.round(size.h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const v = computeView(size.w, size.h);
    viewRef.current = v;
    const X = (mm: number) => v.ox + mm * v.scale;
    const Y = (mm: number) => v.oy + mm * v.scale;

    ctx.clearRect(0, 0, size.w, size.h);
    // 底板与尺区
    ctx.fillStyle = '#eef2f7';
    ctx.fillRect(0, 0, size.w, size.h);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, size.w, PAD_T);
    ctx.fillRect(0, 0, PAD_L, size.h);
    ctx.strokeStyle = '#dbe3ee';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, PAD_T + 0.5);
    ctx.lineTo(size.w, PAD_T + 0.5);
    ctx.moveTo(PAD_L + 0.5, 0);
    ctx.lineTo(PAD_L + 0.5, size.h);
    ctx.stroke();

    // 标尺刻度（自适应步长）
    const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500];
    const step = steps.find((s) => s * v.scale >= 12) ?? 500;
    ctx.font = '9px ui-sans-serif, system-ui, "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#7b8aa0';
    ctx.strokeStyle = '#b6c2d4';
    ctx.lineWidth = 1;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    for (let mm = 0; mm <= paper.widthMm + 0.01; mm += step) {
      const px = X(mm);
      ctx.beginPath();
      ctx.moveTo(px + 0.5, v.oy - 8);
      ctx.lineTo(px + 0.5, v.oy);
      ctx.stroke();
      ctx.fillText(String(Math.round(mm)), px, v.oy - 12);
    }
    ctx.textAlign = 'right';
    for (let mm = 0; mm <= paper.heightMm + 0.01; mm += step) {
      const py = Y(mm);
      ctx.beginPath();
      ctx.moveTo(v.ox - 8, py + 0.5);
      ctx.lineTo(v.ox, py + 0.5);
      ctx.stroke();
      ctx.fillText(String(Math.round(mm)), v.ox - 12, py + 3);
    }

    // 纸张
    ctx.save();
    ctx.shadowColor = 'rgba(15,23,42,0.22)';
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 7;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(v.ox, v.oy, v.pw, v.ph);
    ctx.restore();
    ctx.strokeStyle = '#8fa0b8';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(v.ox + 0.6, v.oy + 0.6, v.pw - 1.2, v.ph - 1.2);

    // 咬口留白区
    const g = paper.gripperMm;
    let gripPx: { x: number; y: number; w: number; h: number };
    let boundary: { x1: number; y1: number; x2: number; y2: number };
    if (side === 'top') {
      gripPx = { x: v.ox, y: v.oy, w: v.pw, h: g * v.scale };
      boundary = { x1: v.ox, y1: Y(g), x2: v.ox + v.pw, y2: Y(g) };
    } else if (side === 'bottom') {
      gripPx = { x: v.ox, y: Y(paper.heightMm - g), w: v.pw, h: g * v.scale };
      boundary = { x1: v.ox, y1: Y(paper.heightMm - g), x2: v.ox + v.pw, y2: Y(paper.heightMm - g) };
    } else if (side === 'left') {
      gripPx = { x: v.ox, y: v.oy, w: g * v.scale, h: v.ph };
      boundary = { x1: X(g), y1: v.oy, x2: X(g), y2: v.oy + v.ph };
    } else {
      gripPx = { x: X(paper.widthMm - g), y: v.oy, w: g * v.scale, h: v.ph };
      boundary = { x1: X(paper.widthMm - g), y1: v.oy, x2: X(paper.widthMm - g), y2: v.oy + v.ph };
    }
    ctx.fillStyle = 'rgba(245,158,11,0.16)';
    ctx.fillRect(gripPx.x, gripPx.y, gripPx.w, gripPx.h);
    const hatch = getHatch(ctx);
    if (hatch) {
      ctx.fillStyle = hatch;
      ctx.fillRect(gripPx.x, gripPx.y, gripPx.w, gripPx.h);
    }
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([7, 4]);
    ctx.beginPath();
    ctx.moveTo(boundary.x1, boundary.y1);
    ctx.lineTo(boundary.x2, boundary.y2);
    ctx.stroke();
    ctx.setLineDash([]);

    // 咬口标注芯片（纸外）
    const gripLabel = `咬口 ${g}mm`;
    ctx.font = '600 11px ui-sans-serif, system-ui, "Microsoft YaHei", sans-serif';
    const chipW = ctx.measureText(gripLabel).width + 16;
    const chipH = 20;
    const drawChip = (cx: number, cy: number, rotate: boolean) => {
      ctx.save();
      ctx.translate(cx, cy);
      if (rotate) ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = '#f59e0b';
      roundRect(ctx, -chipW / 2, -chipH / 2, chipW, chipH, 10);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(gripLabel, 0, 0.5);
      ctx.restore();
    };
    if (side === 'top') drawChip(v.ox + v.pw / 2, v.oy - 26, false);
    else if (side === 'bottom') drawChip(v.ox + v.pw / 2, v.oy + v.ph + 20, false);
    else if (side === 'left') drawChip(v.ox - 26, v.oy + v.ph / 2, true);
    else drawChip(v.ox + v.pw + 26, v.oy + v.ph / 2, true);

    // 小件
    const issueMap = validation.byPlacement;
    for (const p of sheet.placements) {
      const order = ordersById.get(p.orderId);
      const color = CATEGORY_COLORS[order?.category ?? '其他'] ?? '#64748b';
      const rx = X(p.x);
      const ry = Y(p.y);
      const rw = p.w * v.scale;
      const rh = p.h * v.scale;
      const hasErr = (issueMap[p.id]?.length ?? 0) > 0;
      const isSel = selected?.kind === 'placement' && selected.id === p.id;

      // 出血框底色
      ctx.fillStyle = hasErr ? 'rgba(220,38,38,0.14)' : hexAlpha(color, 0.1);
      ctx.fillRect(rx, ry, rw, rh);

      // 出血框虚线边
      ctx.strokeStyle = hasErr ? '#dc2626' : hexAlpha(color, 0.75);
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);
      ctx.setLineDash([]);

      // 成品区域（内缩出血）
      const bleedPx = (order?.bleedMm ?? 0) * v.scale;
      const fx = rx + bleedPx;
      const fy = ry + bleedPx;
      const fw = rw - bleedPx * 2;
      const fh = rh - bleedPx * 2;
      if (fw > 2 && fh > 2) {
        ctx.fillStyle = hasErr ? 'rgba(220,38,38,0.10)' : hexAlpha(color, 0.2);
        ctx.fillRect(fx, fy, fw, fh);
        ctx.strokeStyle = hasErr ? '#dc2626' : color;
        ctx.lineWidth = 1.1;
        ctx.strokeRect(fx + 0.5, fy + 0.5, fw - 1, fh - 1);
      }

      // 文字标签（字号随成品框自动收缩，尽量完整显示订单号与序号）
      if (fw >= 34 && fh >= 14) {
        const fontStack = 'ui-sans-serif, system-ui, "Microsoft YaHei", sans-serif';
        const codeLabel = `${order?.code ?? p.orderId} #${p.seq}${p.waste ? ' 损' : ''}`;
        let fs = Math.max(7, Math.min(12, Math.min(fw, fh) * 0.24));
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = hasErr ? '#991b1b' : '#1e293b';
        ctx.font = `700 ${fs}px ${fontStack}`;
        while (fs > 7 && ctx.measureText(codeLabel).width > fw - 6) {
          fs = Math.max(7, fs - 0.5);
          ctx.font = `700 ${fs}px ${fontStack}`;
        }
        ctx.fillText(fitText(ctx, codeLabel, fw - 6), fx + 3, fy + 2);
        if (fh >= 26 && fw >= 56 && order) {
          let fs2 = Math.max(6.5, fs - 1.5);
          ctx.font = `400 ${fs2}px ${fontStack}`;
          while (fs2 > 6.5 && ctx.measureText(order.product).width > fw - 6) {
            fs2 = Math.max(6.5, fs2 - 0.5);
            ctx.font = `400 ${fs2}px ${fontStack}`;
          }
          ctx.fillStyle = hasErr ? '#b91c1c' : '#475569';
          ctx.fillText(fitText(ctx, order.product, fw - 6), fx + 3, fy + fs + 3);
        }
        if (p.rotated) {
          ctx.font = `700 ${Math.min(13, fs + 2)}px ${fontStack}`;
          ctx.fillStyle = color;
          ctx.textAlign = 'right';
          ctx.textBaseline = 'bottom';
          ctx.fillText('↻', fx + fw - 3, fy + fh - 2);
        }
      }

      // 放损角标
      if (p.waste && fw >= 30) {
        const tag = '放损';
        ctx.font = '700 9px ui-sans-serif, system-ui, "Microsoft YaHei", sans-serif';
        const tw = ctx.measureText(tag).width + 8;
        const th = 13;
        const tx = rx + rw - tw - 2;
        const ty = ry + 2;
        ctx.fillStyle = '#b45309';
        roundRect(ctx, tx, ty, tw, th, 3);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tag, tx + tw / 2, ty + th / 2 + 0.5);
      }

      // 错误红标
      if (hasErr) {
        const cx = rx + rw - 9;
        const cy = ry + 9;
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(cx, cy, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = '900 11px ui-sans-serif, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('!', cx, cy + 0.5);
      }

      // 选中框
      if (isSel) {
        ctx.strokeStyle = '#2563eb';
        ctx.lineWidth = 2.6;
        ctx.strokeRect(rx - 1.5, ry - 1.5, rw + 3, rh + 3);
      }
    }

    // 裁切线（贯通整纸）
    for (const line of sheet.cutLines) {
      const isSel = selected?.kind === 'line' && selected.id === line.id;
      const posPx = line.axis === 'v' ? X(line.pos) : Y(line.pos);
      ctx.strokeStyle = isSel ? '#7c3aed' : '#e11d48';
      ctx.lineWidth = isSel ? 2.6 : 1.7;
      if (isSel) {
        ctx.shadowColor = 'rgba(124,58,237,0.5)';
        ctx.shadowBlur = 8;
      }
      ctx.beginPath();
      if (line.axis === 'v') {
        ctx.moveTo(posPx, v.oy);
        ctx.lineTo(posPx, v.oy + v.ph);
      } else {
        ctx.moveTo(v.ox, posPx);
        ctx.lineTo(v.ox + v.pw, posPx);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;

      // 线端拖拽手柄（落在纸边端点上，避免压住标尺与标注）
      const handlePts =
        line.axis === 'v'
          ? [
              { x: posPx, y: v.oy },
              { x: posPx, y: v.oy + v.ph },
            ]
          : [
              { x: v.ox, y: posPx },
              { x: v.ox + v.pw, y: posPx },
            ];
      for (const hp of handlePts) {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = isSel ? '#7c3aed' : '#e11d48';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(hp.x, hp.y, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isSel ? '#7c3aed' : '#e11d48';
        ctx.beginPath();
        ctx.arc(hp.x, hp.y, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 拖动吸附辅助线
    const guides = dragRef.current?.guides ?? [];
    if (guides.length) {
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([8, 4]);
      for (const g of guides) {
        ctx.beginPath();
        if (g.axis === 'v') {
          const px = X(g.pos);
          ctx.moveTo(px, v.oy);
          ctx.lineTo(px, v.oy + v.ph);
        } else {
          const py = Y(g.pos);
          ctx.moveTo(v.ox, py);
          ctx.lineTo(v.ox + v.pw, py);
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }
  }, [size, paper, side, sheet, ordersById, validation, selected, redrawTick]);

  // ———————————————— 交互命中 ————————————————
  const toCss = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const hitTest = (cx: number, cy: number):
    | { kind: 'line-handle'; line: CutLine }
    | { kind: 'line'; line: CutLine }
    | { kind: 'placement'; id: string }
    | null => {
    const v = viewRef.current;
    if (!v) return null;
    // 1) 裁切线端点手柄（纸边端点，命中半径放宽）
    for (const line of sheet.cutLines) {
      const pts =
        line.axis === 'v'
          ? [
              { x: v.ox + line.pos * v.scale, y: v.oy },
              { x: v.ox + line.pos * v.scale, y: v.oy + v.ph },
            ]
          : [
              { x: v.ox, y: v.oy + line.pos * v.scale },
              { x: v.ox + v.pw, y: v.oy + line.pos * v.scale },
            ];
      for (const hp of pts) {
        if (Math.hypot(cx - hp.x, cy - hp.y) <= 12) return { kind: 'line-handle', line };
      }
    }
    // 2) 小件（后画的在上，倒序命中）
    for (let i = sheet.placements.length - 1; i >= 0; i--) {
      const p = sheet.placements[i];
      const rx = v.ox + p.x * v.scale;
      const ry = v.oy + p.y * v.scale;
      const rw = p.w * v.scale;
      const rh = p.h * v.scale;
      if (cx >= rx - 2 && cx <= rx + rw + 2 && cy >= ry - 2 && cy <= ry + rh + 2) {
        return { kind: 'placement', id: p.id };
      }
    }
    // 3) 裁切线本体（纸内及手柄附近）
    for (const line of sheet.cutLines) {
      if (line.axis === 'v') {
        const px = v.ox + line.pos * v.scale;
        if (Math.abs(cx - px) <= 7 && cy >= v.oy - 16 && cy <= v.oy + v.ph + 16) {
          return { kind: 'line', line };
        }
      } else {
        const py = v.oy + line.pos * v.scale;
        if (Math.abs(cy - py) <= 7 && cx >= v.ox - 16 && cx <= v.ox + v.pw + 16) {
          return { kind: 'line', line };
        }
      }
    }
    return null;
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const canvas = canvasRef.current!;
    canvas.setPointerCapture(e.pointerId);
    const pt = toCss(e);
    const hit = hitTest(pt.x, pt.y);
    const v = viewRef.current!;
    if (!hit) {
      dragRef.current = null;
      propsRef.current.onSelect(null);
      return;
    }
    if (hit.kind === 'placement') {
      const p = sheet.placements.find((q) => q.id === hit.id)!;
      const pmx = (pt.x - v.ox) / v.scale;
      const pmy = (pt.y - v.oy) / v.scale;
      dragRef.current = {
        mode: 'place',
        id: p.id,
        grabX: pmx - p.x,
        grabY: pmy - p.y,
        guides: [],
      };
      propsRef.current.onSelect({ kind: 'placement', id: p.id });
      canvas.style.cursor = 'grabbing';
    } else {
      dragRef.current = {
        mode: 'line',
        id: hit.line.id,
        axis: hit.line.axis,
        guides: [],
      };
      propsRef.current.onSelect({ kind: 'line', id: hit.line.id });
      canvas.style.cursor = hit.line.axis === 'v' ? 'ew-resize' : 'ns-resize';
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const drag = dragRef.current;
    const v = viewRef.current;
    if (!v) return;
    const pt = toCss(e);

    if (!drag) {
      const hit = hitTest(pt.x, pt.y);
      canvas.style.cursor = hit
        ? hit.kind === 'placement'
          ? 'grab'
          : hit.line.axis === 'v'
            ? 'ew-resize'
            : 'ns-resize'
        : 'default';
      return;
    }

    const pmx = (pt.x - v.ox) / v.scale;
    const pmy = (pt.y - v.oy) / v.scale;
    const snapMm = SNAP_PX / v.scale;
    const cur = propsRef.current;

    if (drag.mode === 'place') {
      const p = sheet.placements.find((q) => q.id === drag.id);
      if (!p) return;
      let nx = pmx - (drag.grabX ?? 0);
      let ny = pmy - (drag.grabY ?? 0);

      // 吸附目标：裁切线、纸边、咬口分界、其他小件出血框边
      const vLinePos = sheet.cutLines.filter((l) => l.axis === 'v').map((l) => l.pos);
      const hLinePos = sheet.cutLines.filter((l) => l.axis === 'h').map((l) => l.pos);
      const g = paper.gripperMm;
      const xTargets = [0, paper.widthMm, ...vLinePos];
      const yTargets = [0, paper.heightMm, ...hLinePos];
      if (side === 'left') xTargets.push(g);
      if (side === 'right') xTargets.push(paper.widthMm - g);
      if (side === 'top') yTargets.push(g);
      if (side === 'bottom') yTargets.push(paper.heightMm - g);
      for (const q of sheet.placements) {
        if (q.id === p.id) continue;
        xTargets.push(q.x, q.x + q.w);
        yTargets.push(q.y, q.y + q.h);
      }

      const guides: DragState['guides'] = [];
      const leftSnap = snapValue(nx, xTargets, snapMm);
      const rightSnap = snapValue(nx + p.w, xTargets, snapMm);
      if (leftSnap.target !== null && Math.abs(leftSnap.value - nx) <= Math.abs(rightSnap.value - (nx + p.w))) {
        nx = leftSnap.value;
        guides.push({ axis: 'v', pos: leftSnap.target });
      } else if (rightSnap.target !== null) {
        nx = rightSnap.value - p.w;
        guides.push({ axis: 'v', pos: rightSnap.target });
      }
      const topSnap = snapValue(ny, yTargets, snapMm);
      const bottomSnap = snapValue(ny + p.h, yTargets, snapMm);
      if (topSnap.target !== null && Math.abs(topSnap.value - ny) <= Math.abs(bottomSnap.value - (ny + p.h))) {
        ny = topSnap.value;
        guides.push({ axis: 'h', pos: topSnap.target });
      } else if (bottomSnap.target !== null) {
        ny = bottomSnap.value - p.h;
        guides.push({ axis: 'h', pos: bottomSnap.target });
      }

      // 限制在纸面内（超出会由校验标红的极端情况仅出现在自动排版超界时）
      if (p.w <= paper.widthMm) nx = Math.min(Math.max(nx, 0), paper.widthMm - p.w);
      if (p.h <= paper.heightMm) ny = Math.min(Math.max(ny, 0), paper.heightMm - p.h);

      drag.guides = guides;
      cur.onMovePlacement(sheet.id, p.id, r2(nx), r2(ny));
    } else {
      const line = sheet.cutLines.find((l) => l.id === drag.id);
      if (!line) return;
      const targets = sheet.cutLines
        .filter((l) => l.axis === drag.axis && l.id !== line.id)
        .map((l) => l.pos);
      const edgeTargets: number[] = [];
      for (const p of sheet.placements) {
        if (drag.axis === 'v') edgeTargets.push(p.x, p.x + p.w);
        else edgeTargets.push(p.y, p.y + p.h);
      }
      const raw = drag.axis === 'v' ? pmx : pmy;
      const span = drag.axis === 'v' ? paper.widthMm : paper.heightMm;
      const snapped = snapValue(raw, [...targets, ...edgeTargets], snapMm);
      let pos = snapped.value;
      pos = Math.min(Math.max(pos, 0), span);
      drag.guides = snapped.target !== null ? [{ axis: drag.axis!, pos: snapped.target }] : [];
      cur.onMoveLine(sheet.id, line.id, r2(pos));
    }
  };

  const endDrag = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current) {
      dragRef.current = null;
      setRedrawTick((t) => t + 1);
    }
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (canvasRef.current) canvasRef.current.style.cursor = 'default';
  };

  return (
    <div ref={wrapRef} className="canvas-wrap">
      <canvas
        ref={canvasRef}
        className="layout-canvas"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      />
    </div>
  );
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function hexAlpha(hex: string, alpha: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return `rgba(100,116,139,${alpha})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}
