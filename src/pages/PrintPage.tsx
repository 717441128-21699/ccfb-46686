import { useMemo } from 'react';
import type { Order, PaperSize, Sheet, Side } from '../types';
import { useAppState } from '../store';
import { aggregateByOrder, planTotals } from '../planner';
import { GRIPPER_SIDE_LABEL, CATEGORY_COLORS } from '../seed';
import { validateSheet } from '../geometry';
import { Button, Badge } from '../components/ui';

function fmtTime(ts: number): string {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export default function PrintPage() {
  const { orders, papers, settings, plan } = useAppState();
  const ordersById = useMemo(() => new Map(orders.map((o) => [o.id, o])), [orders]);

  const sheetStatus = useMemo(() => {
    if (!plan) return new Map<string, boolean>();
    const paper = papers.find((p) => p.id === settings.paperId) ?? papers[0];
    return new Map(
      plan.sheets.map((s) => [s.id, validateSheet(s, paper, settings.gripperSide, ordersById).valid]),
    );
  }, [plan, papers, settings.paperId, settings.gripperSide, ordersById]);

  if (!plan) {
    return (
      <div className="page">
        <div className="card empty-page">
          <h2>还没有拼版方案</h2>
          <p>请先在订单列表加入订单，并到拼版工作台生成方案。</p>
          <a className="btn btn-primary" href="#/impose">
            去拼版工作台
          </a>
        </div>
      </div>
    );
  }

  const paper = papers.find((p) => p.id === settings.paperId) ?? papers[0];
  const aggs = aggregateByOrder(plan, orders).filter((a) => a.order.included);
  const totals = planTotals(plan);
  const allValid = plan.sheets.every((s) => sheetStatus.get(s.id));
  const ticketNo = `PJ-${new Date(plan.createdAt).getFullYear()}${String(
    new Date(plan.createdAt).getMonth() + 1,
  ).padStart(2, '0')}${String(new Date(plan.createdAt).getDate()).padStart(2, '0')}-${String(
    plan.createdAt % 100000,
  ).padStart(5, '0')}`;

  return (
    <div className="page print-page">
      <div className="print-toolbar no-print">
        <a className="btn btn-ghost" href="#/orders">
          ← 订单列表
        </a>
        <a className="btn btn-ghost" href="#/impose">
          ← 返回拼版调整
        </a>
        <div className="print-toolbar-right">
          {!allValid && <Badge tone="red">部分印张存在规则问题，请回拼版页处理</Badge>}
          <Button variant="primary" onClick={() => window.print()}>
            🖨 打印 / 另存 PDF
          </Button>
        </div>
      </div>

      <div className="print-document">
        <header className="ticket-head">
          <div>
            <h1>印刷拼版作业单</h1>
            <p className="ticket-sub">名片 · 不干胶标签 · 吊牌 / 小卡 合版拼印</p>
          </div>
          <div className="ticket-meta-box">
            <div>
              <span>作业单号</span>
              <b className="mono">{ticketNo}</b>
            </div>
            <div>
              <span>生成时间</span>
              <b>{fmtTime(plan.createdAt)}</b>
            </div>
          </div>
        </header>

        <section className="ticket-meta-grid">
          <MetaItem label="纸张规格" value={`${paper.name}（${paper.widthMm}×${paper.heightMm}mm）`} />
          <MetaItem label="咬口位置" value={`${GRIPPER_SIDE_LABEL[settings.gripperSide]}，宽 ${paper.gripperMm}mm`} />
          <MetaItem label="放损率" value={`${Math.round(settings.wasteRate * 100)}%（多拼副本标「放损」）`} />
          <MetaItem label="自动拼版策略" value={plan.meta.chosenStrategy} />
          <MetaItem label="订单数" value={`${aggs.length} 个（纳入拼版）`} />
          <MetaItem label="用纸总数" value={`${totals.sheets} 张 ${paper.name.split(' ')[0]}`} highlight />
        </section>

        <section className="ticket-summary">
          <div className="ticket-stat">
            <b>{totals.sheets}</b>
            <span>印张（大纸）</span>
          </div>
          <div className="ticket-stat">
            <b>{totals.placements.toLocaleString()}</b>
            <span>拼件总数（含出血框）</span>
          </div>
          <div className="ticket-stat">
            <b className="text-amber">{totals.waste.toLocaleString()}</b>
            <span>放损件</span>
          </div>
          <div className="ticket-stat">
            <b>{totals.cutLines}</b>
            <span>通长裁切线</span>
          </div>
          <div className="ticket-stat">
            <b className={allValid ? 'text-green' : 'text-red'}>{allValid ? '全部合格' : '有问题'}</b>
            <span>版面规则校验</span>
          </div>
        </section>

        <section className="ticket-section">
          <h2>一、订单数量核对（实拼不得少于订单数量）</h2>
          <div className="table-scroll">
            <table className="data-table print-table">
              <thead>
                <tr>
                  <th>订单号</th>
                  <th>客户</th>
                  <th>产品</th>
                  <th className="num">成品 mm</th>
                  <th className="num">订单量</th>
                  <th className="num">正品实拼</th>
                  <th className="num">放损</th>
                  <th className="num">合计</th>
                  <th>分布印张</th>
                  <th>核对</th>
                </tr>
              </thead>
              <tbody>
                {aggs.map((a) => {
                  const ok = a.genuine >= a.order.quantity;
                  return (
                    <tr key={a.order.id}>
                      <td className="mono">{a.order.code}</td>
                      <td>{a.order.customer}</td>
                      <td>{a.order.product}</td>
                      <td className="num mono">
                        {a.order.widthMm}×{a.order.heightMm}
                        <em className="bleed-note"> +{a.order.bleedMm}出血</em>
                      </td>
                      <td className="num mono strong">{a.order.quantity.toLocaleString()}</td>
                      <td className="num mono">{a.genuine.toLocaleString()}</td>
                      <td className="num mono text-amber">{a.waste.toLocaleString()}</td>
                      <td className="num mono strong">{a.placed.toLocaleString()}</td>
                      <td className="sheet-refs">
                        {a.sheetIndexes.map((i) => (
                          <span key={i} className="sheet-ref">
                            {i}
                          </span>
                        ))}
                      </td>
                      <td>
                        {ok ? (
                          <Badge tone="green">✓ 足量</Badge>
                        ) : (
                          <Badge tone="red">缺 {a.shortage}</Badge>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={4}>合计</td>
                  <td className="num mono strong">
                    {aggs.reduce((s, a) => s + a.order.quantity, 0).toLocaleString()}
                  </td>
                  <td className="num mono strong">{aggs.reduce((s, a) => s + a.genuine, 0).toLocaleString()}</td>
                  <td className="num mono text-amber strong">{totals.waste.toLocaleString()}</td>
                  <td className="num mono strong">{totals.placements.toLocaleString()}</td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        <section className="ticket-section">
          <h2>二、每张纸的拼版明细（共 {plan.sheets.length} 张）</h2>
          <div className="sheet-cards">
            {plan.sheets.map((s) => (
              <SheetCard
                key={s.id}
                sheet={s}
                paper={paper}
                side={settings.gripperSide}
                ordersById={ordersById}
                valid={sheetStatus.get(s.id) ?? true}
              />
            ))}
          </div>
        </section>

        <footer className="ticket-foot">
          <p>
            裁切要求：所有裁切线均为从纸边直通另一边的通长线；小件出血框互不重叠；咬口条内无内容。
            上机前请按本单逐张核对画布与实物。
          </p>
          <p className="ticket-sign">
            拼版：__________　　校对：__________　　机长：__________　　日期：__________
          </p>
        </footer>
      </div>
    </div>
  );
}

function MetaItem({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className={`meta-item ${highlight ? 'meta-highlight' : ''}`}>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

function SheetCard({
  sheet,
  paper,
  side,
  ordersById,
  valid,
}: {
  sheet: Sheet;
  paper: PaperSize;
  side: Side;
  ordersById: Map<string, Order>;
  valid: boolean;
}) {
  const rows = useMemo(() => {
    const m = new Map<string, { count: number; waste: number }>();
    for (const p of sheet.placements) {
      const e = m.get(p.orderId) ?? { count: 0, waste: 0 };
      e.count += 1;
      if (p.waste) e.waste += 1;
      m.set(p.orderId, e);
    }
    return [...m.entries()].map(([orderId, e]) => ({
      orderId,
      order: ordersById.get(orderId),
      ...e,
    }));
  }, [sheet, ordersById]);

  return (
    <article className="sheet-card">
      <header className="sheet-card-head">
        <div className="sheet-card-title">
          <h3>第 {sheet.index} 张印张</h3>
          <span className="muted">
            {paper.name} · {sheet.placements.length} 件 · {sheet.cutLines.length} 条裁切线
          </span>
        </div>
        {valid ? <Badge tone="green">规则通过</Badge> : <Badge tone="red">存在问题</Badge>}
      </header>
      <div className="sheet-card-body">
        <SheetThumb sheet={sheet} paper={paper} side={side} ordersById={ordersById} />
        <div className="sheet-order-list">
          <table className="mini-table">
            <thead>
              <tr>
                <th>订单</th>
                <th>产品</th>
                <th className="num">件数</th>
                <th className="num">放损</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.orderId}>
                  <td className="mono">{r.order?.code ?? r.orderId}</td>
                  <td>
                    <span className="cat-dot inline" style={{ background: CATEGORY_COLORS[r.order?.category ?? '其他'] }} />
                    {r.order?.product ?? '已删除订单'}
                  </td>
                  <td className="num mono strong">{r.count}</td>
                  <td className="num mono text-amber">{r.waste || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </article>
  );
}

function SheetThumb({
  sheet,
  paper,
  side,
  ordersById,
}: {
  sheet: Sheet;
  paper: PaperSize;
  side: Side;
  ordersById: Map<string, Order>;
}) {
  const grip = paper.gripperMm;
  const gripRect =
    side === 'top'
      ? { x: 0, y: 0, w: paper.widthMm, h: grip }
      : side === 'bottom'
        ? { x: 0, y: paper.heightMm - grip, w: paper.widthMm, h: grip }
        : side === 'left'
          ? { x: 0, y: 0, w: grip, h: paper.heightMm }
          : { x: paper.widthMm - grip, y: 0, w: grip, h: paper.heightMm };
  return (
    <svg
      className="sheet-thumb"
      viewBox={`0 0 ${paper.widthMm} ${paper.heightMm}`}
      role="img"
      aria-label={`第 ${sheet.index} 张拼版示意图`}
    >
      <rect x={0} y={0} width={paper.widthMm} height={paper.heightMm} fill="#ffffff" stroke="#94a3b8" strokeWidth={2} />
      <rect {...gripRect} fill="#f59e0b" fillOpacity={0.25} />
      {sheet.placements.map((p) => {
        const o = ordersById.get(p.orderId);
        const color = CATEGORY_COLORS[o?.category ?? '其他'] ?? '#64748b';
        return (
          <rect
            key={p.id}
            x={p.x}
            y={p.y}
            width={p.w}
            height={p.h}
            fill={color}
            fillOpacity={p.waste ? 0.4 : 0.16}
            stroke={color}
            strokeWidth={1.5}
          />
        );
      })}
      {sheet.cutLines.map((l) => (
        <line
          key={l.id}
          x1={l.axis === 'v' ? l.pos : 0}
          y1={l.axis === 'h' ? l.pos : 0}
          x2={l.axis === 'v' ? l.pos : paper.widthMm}
          y2={l.axis === 'h' ? l.pos : paper.heightMm}
          stroke="#e11d48"
          strokeWidth={2.2}
        />
      ))}
    </svg>
  );
}
