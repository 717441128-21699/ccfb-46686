import { useEffect, useMemo, useRef, useState } from 'react';
import type { CutLine, Order, Placement, Sheet } from '../types';
import { store, useAppState } from '../store';
import { WASTE_RATES, GRIPPER_SIDE_LABEL, CATEGORY_COLORS } from '../seed';
import { ALIGN_TOL, validateSheet, type SheetValidation } from '../geometry';
import { comparePapers, planTotals } from '../planner';
import LayoutCanvas, { type Selection } from '../components/LayoutCanvas';
import { Button, Badge, SectionTitle, EmptyHint } from '../components/ui';

type PaperStat = ReturnType<typeof comparePapers>[number];

const SIDE_LAYOUT: { side: 'top' | 'left' | 'right' | 'bottom'; label: string; area: string }[] = [
  { side: 'top', label: '上边', area: 'g-top' },
  { side: 'left', label: '左边', area: 'g-left' },
  { side: 'right', label: '右边', area: 'g-right' },
  { side: 'bottom', label: '下边', area: 'g-bottom' },
];

export default function ImpositionPage() {
  const { orders, papers, settings, plan } = useAppState();
  const paper = papers.find((p) => p.id === settings.paperId) ?? papers[0];
  const ordersById = useMemo(() => new Map(orders.map((o) => [o.id, o])), [orders]);

  const [sheetIndex, setSheetIndex] = useState(0);
  const [selected, setSelected] = useState<Selection | null>(null);
  const [paperStats, setPaperStats] = useState<PaperStat[] | null>(null);
  const valCache = useRef(new Map<string, { ref: Sheet; v: SheetValidation }>());

  const sheets = plan?.sheets ?? [];
  const idx = Math.min(sheetIndex, Math.max(0, sheets.length - 1));
  const sheet = sheets[idx];

  // 方案重建后清空校验缓存
  useEffect(() => {
    valCache.current.clear();
  }, [plan?.createdAt]);

  // 换纸对比（延迟计算，避免阻塞首屏画布）
  useEffect(() => {
    let cancelled = false;
    const t = window.setTimeout(() => {
      const stats = comparePapers(orders, papers, {
        gripperSide: settings.gripperSide,
        wasteRate: settings.wasteRate,
      });
      if (!cancelled) setPaperStats(stats);
    }, 80);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [orders, papers, settings.gripperSide, settings.wasteRate]);

  // 每张印张的校验结果（未变化的印张走缓存，拖拽时只重算当前张）
  const validations: SheetValidation[] = useMemo(() => {
    return sheets.map((s) => {
      const hit = valCache.current.get(s.id);
      if (hit && hit.ref === s) return hit.v;
      const v = validateSheet(s, paper, settings.gripperSide, ordersById);
      valCache.current.set(s.id, { ref: s, v });
      return v;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheets, paper, settings.gripperSide, ordersById]);

  const validation = sheet ? validations[idx] : null;
  const totals = plan ? planTotals(plan) : { sheets: 0, placements: 0, waste: 0, cutLines: 0 };

  const selectSheet = (i: number) => {
    setSheetIndex(i);
    setSelected(null);
  };

  const doReplan = () => {
    if (plan?.manual && !window.confirm('重新自动拼版将丢弃当前所有手动拖动 / 裁切线调整，确定继续？')) return;
    store.replan();
    setSelected(null);
    setSheetIndex(0);
  };

  // 键盘微调 / 旋转 / 删线
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return;
      }
      if (!sheet || !selected) return;
      const step = e.shiftKey ? 5 : 1;
      if (selected.kind === 'placement') {
        const p = sheet.placements.find((q) => q.id === selected.id);
        if (!p) return;
        const round = (n: number) => Math.round(n * 100) / 100;
        if (e.key === 'ArrowLeft') {
          store.movePlacement(sheet.id, p.id, round(p.x - step), p.y);
          e.preventDefault();
        } else if (e.key === 'ArrowRight') {
          store.movePlacement(sheet.id, p.id, round(p.x + step), p.y);
          e.preventDefault();
        } else if (e.key === 'ArrowUp') {
          store.movePlacement(sheet.id, p.id, p.x, round(p.y - step));
          e.preventDefault();
        } else if (e.key === 'ArrowDown') {
          store.movePlacement(sheet.id, p.id, p.x, round(p.y + step));
          e.preventDefault();
        } else if (e.key === 'r' || e.key === 'R') {
          const o = ordersById.get(p.orderId);
          if (o?.rotateAllowed) store.rotatePlacement(sheet.id, p.id);
          else window.alert('该订单方向固定，不允许旋转。');
        }
      } else {
        const line = sheet.cutLines.find((l) => l.id === selected.id);
        if (!line) return;
        const round = (n: number) => Math.round(n * 100) / 100;
        if (e.key === 'ArrowLeft' && line.axis === 'v') {
          store.moveCutLine(sheet.id, line.id, round(line.pos - step));
          e.preventDefault();
        } else if (e.key === 'ArrowRight' && line.axis === 'v') {
          store.moveCutLine(sheet.id, line.id, round(line.pos + step));
          e.preventDefault();
        } else if (e.key === 'ArrowUp' && line.axis === 'h') {
          store.moveCutLine(sheet.id, line.id, round(line.pos - step));
          e.preventDefault();
        } else if (e.key === 'ArrowDown' && line.axis === 'h') {
          store.moveCutLine(sheet.id, line.id, round(line.pos + step));
          e.preventDefault();
        } else if (e.key === 'Delete' || e.key === 'Backspace') {
          store.removeCutLine(sheet.id, line.id);
          setSelected(null);
          e.preventDefault();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheet, selected, ordersById]);

  const selectedPlacement: Placement | null =
    selected?.kind === 'placement' && sheet
      ? sheet.placements.find((p) => p.id === selected.id) ?? null
      : null;
  const selectedLine =
    selected?.kind === 'line' && sheet ? sheet.cutLines.find((l) => l.id === selected.id) ?? null : null;

  const addEdgeLinesFor = (p: Placement) => {
    if (!sheet) return;
    const near = (axis: 'h' | 'v', pos: number) =>
      sheet.cutLines.some((l) => l.axis === axis && Math.abs(l.pos - pos) <= ALIGN_TOL);
    if (p.x > 0.5 && !near('v', p.x)) store.addCutLine(sheet.id, 'v', p.x);
    if (p.x + p.w < paper.widthMm - 0.5 && !near('v', p.x + p.w))
      store.addCutLine(sheet.id, 'v', p.x + p.w);
    if (p.y > 0.5 && !near('h', p.y)) store.addCutLine(sheet.id, 'h', p.y);
    if (p.y + p.h < paper.heightMm - 0.5 && !near('h', p.y + p.h))
      store.addCutLine(sheet.id, 'h', p.y + p.h);
  };

  const addCenterLine = (axis: 'h' | 'v') => {
    if (!sheet) return;
    const pos = axis === 'v' ? paper.widthMm / 2 : paper.heightMm / 2;
    const id = store.addCutLine(sheet.id, axis, pos);
    setSelected({ kind: 'line', id });
  };

  const sheetBreakdown = useMemo(() => {
    if (!sheet) return [];
    const m = new Map<string, { count: number; waste: number; firstId: string }>();
    for (const p of sheet.placements) {
      const e = m.get(p.orderId) ?? { count: 0, waste: 0, firstId: p.id };
      e.count += 1;
      if (p.waste) e.waste += 1;
      m.set(p.orderId, e);
    }
    return [...m.entries()].map(([orderId, e]) => ({ orderId, order: ordersById.get(orderId), ...e }));
  }, [sheet, ordersById]);

  if (!plan || sheets.length === 0) {
    return (
      <div className="page">
        <div className="card empty-page">
          <h2>还没有可拼的订单</h2>
          <p>先到订单列表添加至少一个「纳入拼版」的订单，再回到这里自动拼版。</p>
          <a className="btn btn-primary" href="#/orders">
            去订单列表添加
          </a>
        </div>
      </div>
    );
  }

  const errCount = validation?.errorCount ?? 0;

  return (
    <div className="page impose-page">
      <div className="impose-topbar">
        <div className="impose-title">
          <h1>拼版工作台</h1>
          <span className="muted">
            {paper.name} · 咬口{GRIPPER_SIDE_LABEL[settings.gripperSide]} · 放损{' '}
            {Math.round(settings.wasteRate * 100)}%
          </span>
          {plan.manual && <Badge tone="violet">已手动调整</Badge>}
        </div>
        <div className="impose-top-actions">
          <a className="btn btn-ghost btn-sm" href="#/print">
            查看印刷单 →
          </a>
          <Button variant="primary" onClick={doReplan}>
            ↻ 重新自动拼版
          </Button>
        </div>
      </div>

      {plan.warnings.length > 0 && (
        <div className="alert alert-amber">
          <strong>排版警告：</strong>
          {plan.warnings.slice(0, 3).join('；')}
          {plan.warnings.length > 3 && `（等 ${plan.warnings.length} 条）`}
        </div>
      )}

      <div className="impose-grid">
        {/* ————— 左栏：纸张 / 咬口 / 参数 ————— */}
        <aside className="panel side-panel left-panel">
          <SectionTitle>1 · 纸张尺寸</SectionTitle>
          <select
            className="input"
            value={settings.paperId}
            onChange={(e) => store.updateSettings({ paperId: e.target.value })}
          >
            {papers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}（咬口 {p.gripperMm}mm）
              </option>
            ))}
          </select>
          <div className="paper-diagram" aria-label="纸张与咬口示意图">
            <svg viewBox="0 0 120 90" className="paper-svg">
              <rect x="8" y="8" width="104" height="74" rx="2" fill="#fff" stroke="#8fa0b8" strokeWidth="1.5" />
              {SIDE_LAYOUT.map(({ side }) => {
                const g = 7;
                const rects: Record<string, { x: number; y: number; w: number; h: number }> = {
                  top: { x: 8, y: 8, w: 104, h: g },
                  bottom: { x: 8, y: 82 - g, w: 104, h: g },
                  left: { x: 8, y: 8, w: g, h: 74 },
                  right: { x: 112 - g, y: 8, w: g, h: 74 },
                };
                const r = rects[side];
                const active = settings.gripperSide === side;
                return (
                  <rect
                    key={side}
                    x={r.x}
                    y={r.y}
                    width={r.w}
                    height={r.h}
                    fill={active ? '#f59e0b' : '#e2e8f0'}
                    opacity={active ? 0.9 : 0.7}
                    stroke={active ? '#b45309' : 'none'}
                    strokeWidth={1}
                  />
                );
              })}
              <text x="60" y="49" textAnchor="middle" fontSize="9" fill="#64748b">
                版面区
              </text>
            </svg>
          </div>

          <SectionTitle>2 · 咬口在哪一边</SectionTitle>
          <div className="gripper-grid">
            {SIDE_LAYOUT.map(({ side, label }) => (
              <button
                key={side}
                className={`grip-btn grip-${side} ${settings.gripperSide === side ? 'grip-active' : ''}`}
                onClick={() => store.updateSettings({ gripperSide: side })}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="hint-text">咬口条 {paper.gripperMm}mm 内是机器夹爪留白，任何小件（含出血）都不能放入。</p>

          <SectionTitle>3 · 放损率</SectionTitle>
          <div className="segmented">
            {WASTE_RATES.map((r) => (
              <button
                key={r}
                className={settings.wasteRate === r ? 'seg-active' : ''}
                onClick={() => store.updateSettings({ wasteRate: r })}
              >
                {Math.round(r * 100)}%
              </button>
            ))}
          </div>
          <p className="hint-text">按每个订单数量额外多拼的副本自动标为「放损」。</p>

          <SectionTitle>换纸用量对比</SectionTitle>
          <div className="paper-compare">
            {paperStats === null && <EmptyHint>正在计算各纸张拼版张数…</EmptyHint>}
            {paperStats?.map((s) => (
              <button
                key={s.paperId}
                className={`compare-row ${s.paperId === paper.id ? 'compare-active' : ''}`}
                onClick={() => store.updateSettings({ paperId: s.paperId })}
                title="切换到该纸张并重新拼版"
              >
                <span className="compare-name">{s.paperName}</span>
                <span className="compare-meta">
                  <b>{s.sheets}</b> 张 · 利用率 {Math.round(s.utilization * 100)}%
                </span>
              </button>
            ))}
          </div>

          <details className="rules-help">
            <summary>拼版规则（校验依据）</summary>
            <ul>
              <li>任意两个小件连同出血框不得重叠，边贴合允许。</li>
              <li>咬口留白条内不得放置任何小件。</li>
              <li>每条裁切线都从纸的一边直通另一边，且不能穿过小件。</li>
              <li>每个小件四边须对齐裁切线或纸边，保证整刀可裁。</li>
              <li>不允许旋转的订单不会被转；手动旋转也会被阻止。</li>
              <li>实拼正品数不少于订单数量，多出的副本标记为放损。</li>
            </ul>
          </details>
        </aside>

        {/* ————— 中栏：画布 ————— */}
        <main className="panel canvas-panel">
          <div className="sheet-tabs-bar">
            <button
              className="icon-btn"
              disabled={idx === 0}
              onClick={() => selectSheet(Math.max(0, idx - 1))}
              title="上一张"
            >
              ‹
            </button>
            <div className="sheet-tabs">
              {sheets.map((s, i) => {
                const v = validations[i];
                const ok = v?.valid ?? true;
                return (
                  <button
                    key={s.id}
                    className={`sheet-tab ${i === idx ? 'sheet-tab-active' : ''} ${ok ? '' : 'sheet-tab-bad'}`}
                    onClick={() => selectSheet(i)}
                    title={`第 ${i + 1} 张：${s.placements.length} 件，${s.cutLines.length} 条裁切线${ok ? '，规则通过' : `，${v?.errorCount ?? 0} 个问题`}`}
                  >
                    <span className="sheet-tab-no">第 {i + 1} 张</span>
                    <span className="sheet-tab-meta">
                      {s.placements.length} 件
                      <span className={`status-dot ${ok ? 'dot-ok' : 'dot-bad'}`} />
                    </span>
                  </button>
                );
              })}
            </div>
            <button
              className="icon-btn"
              disabled={idx >= sheets.length - 1}
              onClick={() => selectSheet(Math.min(sheets.length - 1, idx + 1))}
              title="下一张"
            >
              ›
            </button>
          </div>

          <LayoutCanvas
            paper={paper}
            side={settings.gripperSide}
            sheet={sheet}
            ordersById={ordersById}
            validation={validation ?? emptyValidation()}
            selected={selected}
            onSelect={setSelected}
            onMovePlacement={store.movePlacement.bind(store)}
            onMoveLine={store.moveCutLine.bind(store)}
          />

          <div className="canvas-hintbar">
            <span>🖱 拖动小件移动（自动吸附裁切线/邻件边）</span>
            <span>✂ 拖线端圆点移动裁切线</span>
            <span>⌨ 方向键微调 1mm（Shift 5mm）· R 旋转 · Delete 删线</span>
            <span className={errCount > 0 ? 'hint-bad' : 'hint-ok'}>
              {errCount > 0 ? `本张 ${errCount} 个规则问题，小件已标红` : '✓ 本张全部规则通过'}
            </span>
          </div>
        </main>

        {/* ————— 右栏：校验 / 选中 / 本张明细 ————— */}
        <aside className="panel side-panel right-panel">
          <section className="right-section">
            <SectionTitle
              extra={
                validation && validation.errorCount > 0 ? (
                  <Badge tone="red">{validation.errorCount} 个问题</Badge>
                ) : (
                  <Badge tone="green">规则通过</Badge>
                )
              }
            >
              规则检查
            </SectionTitle>
            {validation && validation.issues.length === 0 && validation.lineIssues.length === 0 && (
              <div className="ok-box">
                <div className="ok-icon">✓</div>
                <div>
                  <b>第 {sheet.index} 张版面合法</b>
                  <p>无重叠、未压咬口、裁切线贯通且对齐，可直接出版裁切。</p>
                </div>
              </div>
            )}
            <div className="issue-list">
              {validation?.issues.map((iss, i) => (
                <button
                  key={`${iss.placementId}-${iss.kind}-${i}`}
                  className="issue-row"
                  onClick={() => setSelected({ kind: 'placement', id: iss.placementId })}
                >
                  <span className="issue-dot">!</span>
                  <span className="issue-msg">{iss.message}</span>
                </button>
              ))}
              {validation?.lineIssues.map((li) => (
                <div key={li.lineId} className="issue-row issue-line">
                  <span className="issue-dot">!</span>
                  <span className="issue-msg">{li.message}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="right-section">
            <SectionTitle>选中项</SectionTitle>
            {selectedPlacement && (
              <SelectedPlacement
                p={selectedPlacement}
                order={ordersById.get(selectedPlacement.orderId)}
                issues={validation?.byPlacement[selectedPlacement.id] ?? []}
                onRotate={() => {
                  const o = ordersById.get(selectedPlacement.orderId);
                  if (o?.rotateAllowed) store.rotatePlacement(sheet.id, selectedPlacement.id);
                  else window.alert('该订单方向固定，不允许旋转。');
                }}
                onAddEdges={() => addEdgeLinesFor(selectedPlacement)}
              />
            )}
            {selectedLine && (
              <SelectedLine
                line={selectedLine}
                onDelete={() => {
                  store.removeCutLine(sheet.id, selectedLine.id);
                  setSelected(null);
                }}
              />
            )}
            {!selectedPlacement && !selectedLine && (
              <EmptyHint>在画布中点选一个小件或裁切线，可查看详情、旋转或补刀线。</EmptyHint>
            )}
            <div className="line-tools">
              <Button size="sm" onClick={() => addCenterLine('v')}>
                ＋ 竖裁切线
              </Button>
              <Button size="sm" onClick={() => addCenterLine('h')}>
                ＋ 横裁切线
              </Button>
            </div>
            <CutLineList
              sheet={sheet}
              selected={selected}
              onSelect={setSelected}
              onRemove={(id) => {
                store.removeCutLine(sheet.id, id);
                if (selected?.kind === 'line' && selected.id === id) setSelected(null);
              }}
            />
          </section>

          <section className="right-section">
            <SectionTitle>本张印了哪些订单</SectionTitle>
            <div className="breakdown-list">
              {sheetBreakdown.map((row) => (
                <button
                  key={row.orderId}
                  className="breakdown-row"
                  onClick={() => setSelected({ kind: 'placement', id: row.firstId })}
                >
                  <span
                    className="cat-dot"
                    style={{ background: CATEGORY_COLORS[row.order?.category ?? '其他'] }}
                  />
                  <span className="breakdown-main">
                    <b className="mono">{row.order?.code ?? row.orderId}</b>
                    <span>{row.order?.product ?? '（订单已删除）'}</span>
                  </span>
                  <span className="breakdown-count">
                    ×{row.count}
                    {row.waste > 0 && <em className="waste-tag">损{row.waste}</em>}
                  </span>
                </button>
              ))}
            </div>
          </section>

          <section className="right-section">
            <SectionTitle>整批方案概览</SectionTitle>
            <div className="overview-grid">
              <div>
                <b>{totals.sheets}</b>
                <span>印张数</span>
              </div>
              <div>
                <b>{totals.placements}</b>
                <span>拼件总数</span>
              </div>
              <div>
                <b className="text-amber">{totals.waste}</b>
                <span>放损件</span>
              </div>
              <div>
                <b>{totals.cutLines}</b>
                <span>裁切线</span>
              </div>
            </div>
            <div className="strategy-list">
              {plan.meta.strategies.map((s) => (
                <div
                  key={s.name}
                  className={`strategy-row ${s.name === plan.meta.chosenStrategy ? 'strategy-chosen' : ''}`}
                >
                  <span>{s.name}</span>
                  <b>
                    {s.sheets} 张 · {Math.round(s.utilization * 100)}%
                  </b>
                  {s.name === plan.meta.chosenStrategy && <Badge tone="blue">采用</Badge>}
                </div>
              ))}
            </div>
            <a className="btn btn-default btn-sm full-width" href="#/print">
              打开印刷单（每张纸印什么、共几张）→
            </a>
          </section>
        </aside>
      </div>
    </div>
  );
}

function emptyValidation(): SheetValidation {
  return { issues: [], byPlacement: {}, lineIssues: [], errorCount: 0, valid: true };
}

function SelectedPlacement({
  p,
  order,
  issues,
  onRotate,
  onAddEdges,
}: {
  p: Placement;
  order?: Order;
  issues: SheetValidation['issues'];
  onRotate: () => void;
  onAddEdges: () => void;
}) {
  const canRotate = order?.rotateAllowed ?? false;
  return (
    <div className="selected-box">
      <div className="selected-head">
        <Badge tone={order ? catTone(order.category) : 'gray'}>{order?.category ?? '未知'}</Badge>
        <b className="mono">{order?.code ?? p.orderId}</b>
        {p.waste && <Badge tone="amber">放损 #{p.seq}</Badge>}
        {!p.waste && <Badge tone="green">正品 #{p.seq}</Badge>}
      </div>
      <p className="selected-product">{order?.customer} · {order?.product}</p>
      <dl className="geom-grid">
        <div>
          <dt>位置 x,y</dt>
          <dd className="mono">
            {p.x}, {p.y} mm
          </dd>
        </div>
        <div>
          <dt>出血框</dt>
          <dd className="mono">
            {r(p.w)} × {r(p.h)} mm
          </dd>
        </div>
        <div>
          <dt>朝向</dt>
          <dd>{p.rotated ? '旋转 90° ↻' : '正常方向'}</dd>
        </div>
        <div>
          <dt>订单要求</dt>
          <dd>{canRotate ? '可旋转' : '🔒 不可旋转'}</dd>
        </div>
      </dl>
      <div className="selected-actions">
        <Button size="sm" onClick={onRotate} disabled={!canRotate} title={canRotate ? '绕中心旋转 90°（快捷键 R）' : '该订单方向固定，不允许旋转'}>
          ↻ 旋转 90°
        </Button>
        <Button size="sm" variant="default" onClick={onAddEdges}>
          沿此件边缘补刀线
        </Button>
      </div>
      {issues.length > 0 && (
        <ul className="selected-issues">
          {issues.map((i, k) => (
            <li key={k}>{i.message}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SelectedLine({ line, onDelete }: { line: CutLine; onDelete: () => void }) {
  return (
    <div className="selected-box">
      <div className="selected-head">
        <Badge tone="red">{line.axis === 'v' ? '竖裁切线' : '横裁切线'}</Badge>
        <Badge tone={line.kind === 'auto' ? 'blue' : 'violet'}>
          {line.kind === 'auto' ? '自动生成' : '手动添加'}
        </Badge>
      </div>
      <dl className="geom-grid">
        <div>
          <dt>位置</dt>
          <dd className="mono">{line.pos} mm</dd>
        </div>
        <div>
          <dt>跨度</dt>
          <dd>贯穿整张纸</dd>
        </div>
      </dl>
      <div className="selected-actions">
        <Button size="sm" variant="danger" onClick={onDelete}>
          删除这条裁切线（Delete）
        </Button>
      </div>
    </div>
  );
}

function CutLineList({
  sheet,
  selected,
  onSelect,
  onRemove,
}: {
  sheet: Sheet;
  selected: Selection | null;
  onSelect: (s: Selection) => void;
  onRemove: (id: string) => void;
}) {
  const vLines = sheet.cutLines.filter((l) => l.axis === 'v');
  const hLines = sheet.cutLines.filter((l) => l.axis === 'h');
  return (
    <div className="cutline-list">
      <div className="cutline-group">
        <span className="cutline-group-title">竖线（{vLines.length}）</span>
        {vLines.map((l) => (
          <div
            key={l.id}
            className={`cutline-row ${selected?.kind === 'line' && selected.id === l.id ? 'cutline-row-active' : ''}`}
          >
            <button className="cutline-pick" onClick={() => onSelect({ kind: 'line', id: l.id })}>
              <span className="cutline-swatch cutline-swatch-v" />x={l.pos}
            </button>
            <button className="icon-btn icon-danger" onClick={() => onRemove(l.id)} title="删除">
              ✕
            </button>
          </div>
        ))}
      </div>
      <div className="cutline-group">
        <span className="cutline-group-title">横线（{hLines.length}）</span>
        {hLines.map((l) => (
          <div
            key={l.id}
            className={`cutline-row ${selected?.kind === 'line' && selected.id === l.id ? 'cutline-row-active' : ''}`}
          >
            <button className="cutline-pick" onClick={() => onSelect({ kind: 'line', id: l.id })}>
              <span className="cutline-swatch cutline-swatch-h" />y={l.pos}
            </button>
            <button className="icon-btn icon-danger" onClick={() => onRemove(l.id)} title="删除">
              ✕
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function r(n: number) {
  return Math.round(n * 100) / 100;
}

function catTone(c: string): 'blue' | 'teal' | 'amber' | 'violet' | 'gray' {
  switch (c) {
    case '名片':
      return 'blue';
    case '不干胶':
      return 'teal';
    case '吊牌':
      return 'amber';
    case '卡片':
      return 'violet';
    default:
      return 'gray';
  }
}
