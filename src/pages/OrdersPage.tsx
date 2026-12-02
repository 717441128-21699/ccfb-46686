import { useMemo, useState } from 'react';
import type { Category, Order } from '../types';
import { store, useAppState } from '../store';
import { Button, Badge, Toggle } from '../components/ui';
import OrderFormModal from '../components/OrderFormModal';

const CATEGORY_TABS: ('全部' | Category)[] = ['全部', '名片', '不干胶', '吊牌', '卡片', '其他'];

export default function OrdersPage() {
  const { orders, papers, plan } = useAppState();
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState<'全部' | Category>('全部');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Order | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter((o) => {
      if (cat !== '全部' && o.category !== cat) return false;
      if (!q) return true;
      return (
        o.code.toLowerCase().includes(q) ||
        o.customer.toLowerCase().includes(q) ||
        o.product.toLowerCase().includes(q)
      );
    });
  }, [orders, query, cat]);

  const includedOrders = orders.filter((o) => o.included);
  const totalQty = includedOrders.reduce((s, o) => s + o.quantity, 0);
  const catCount = new Set(orders.map((o) => o.category)).size;

  const openNew = () => {
    setEditing(null);
    setModalOpen(true);
  };
  const openEdit = (o: Order) => {
    setEditing(o);
    setModalOpen(true);
  };

  const onDelete = (o: Order) => {
    if (window.confirm(`确定删除订单 ${o.code}（${o.customer}）吗？\n删除后会立即按剩余订单重新拼版。`)) {
      store.deleteOrder(o.id);
    }
  };

  const onReset = () => {
    if (window.confirm('恢复 36 条内置示例订单和 7 种纸张？当前浏览器里的全部修改将被覆盖。')) {
      store.resetSeed();
    }
  };

  return (
    <div className="page orders-page">
      <div className="page-head">
        <div>
          <h1>订单列表</h1>
          <p className="page-sub">
            录入本批要拼的名片、不干胶、吊牌等小活；勾选「纳入拼版」的订单会一起自动拼到大纸上。数据保存在本机浏览器。
          </p>
        </div>
        <div className="page-actions">
          <Button variant="ghost" onClick={onReset}>
            恢复示例数据
          </Button>
          <Button variant="primary" onClick={openNew}>
            ＋ 新增订单
          </Button>
        </div>
      </div>

      <div className="stat-row">
        <div className="stat-card">
          <span className="stat-num">{orders.length}</span>
          <span className="stat-label">订单总数</span>
        </div>
        <div className="stat-card">
          <span className="stat-num">{includedOrders.length}</span>
          <span className="stat-label">纳入拼版</span>
        </div>
        <div className="stat-card">
          <span className="stat-num">{totalQty.toLocaleString()}</span>
          <span className="stat-label">订单成品总数（件）</span>
        </div>
        <div className="stat-card">
          <span className="stat-num">{papers.length}</span>
          <span className="stat-label">可选纸张</span>
        </div>
        <div className="stat-card stat-accent">
          <span className="stat-num">{plan?.sheets.length ?? 0}</span>
          <span className="stat-label">当前方案需印张数</span>
        </div>
        <a className="stat-card stat-link" href="#/impose">
          <span className="stat-go">去拼版 →</span>
          <span className="stat-label">选纸、自动拼、手动调</span>
        </a>
      </div>

      <div className="toolbar">
        <input
          className="input search-input"
          placeholder="搜索订单号 / 客户 / 产品…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="chip-row">
          {CATEGORY_TABS.map((c) => (
            <button
              key={c}
              className={`chip ${cat === c ? 'chip-active' : ''}`}
              onClick={() => setCat(c)}
            >
              {c}
              {c !== '全部' && (
                <span className="chip-count">{orders.filter((o) => o.category === c).length}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="card table-card">
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>订单号</th>
                <th>客户</th>
                <th>产品</th>
                <th className="num">成品尺寸 mm</th>
                <th className="num">出血</th>
                <th className="num">数量</th>
                <th>方向</th>
                <th>纳入</th>
                <th className="ops">操作</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((o) => (
                <tr key={o.id} className={o.included ? '' : 'row-muted'}>
                  <td className="mono">{o.code}</td>
                  <td>{o.customer}</td>
                  <td>
                    <span className="product-cell">
                      <Badge tone={catTone(o.category)}>{o.category}</Badge>
                      <span>{o.product}</span>
                    </span>
                  </td>
                  <td className="num mono">
                    {o.widthMm} × {o.heightMm}
                  </td>
                  <td className="num mono">{o.bleedMm}</td>
                  <td className="num mono strong">{o.quantity.toLocaleString()}</td>
                  <td>
                    {o.rotateAllowed ? (
                      <Badge tone="green" title="自动拼版时可旋转 90° 省纸">
                        可旋转
                      </Badge>
                    ) : (
                      <Badge tone="amber" title="方向固定，自动拼版与手动操作均不可旋转">
                        🔒 固定方向
                      </Badge>
                    )}
                  </td>
                  <td>
                    <Toggle
                      checked={o.included}
                      onChange={() => store.toggleIncluded(o.id)}
                      title="切换是否纳入拼版（会立即重新拼版）"
                    />
                  </td>
                  <td className="ops">
                    <Button size="sm" onClick={() => openEdit(o)}>
                      编辑
                    </Button>{' '}
                    <Button size="sm" variant="danger" onClick={() => onDelete(o)}>
                      删除
                    </Button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={9} className="table-empty">
                    没有匹配的订单，点右上角「新增订单」加一个吧。
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <p className="page-foot-note">
        共 {orders.length} 个订单、{catCount} 个类别；所有数据仅保存在当前浏览器
        localStorage（键 `gang-imposition-v1`），刷新不丢失。
      </p>

      <OrderFormModal open={modalOpen} order={editing} onClose={() => setModalOpen(false)} />
    </div>
  );
}

function catTone(c: Category): 'blue' | 'teal' | 'amber' | 'violet' | 'gray' {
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
