import { useSyncExternalStore } from 'react';
import type {
  AppState,
  CutLine,
  Order,
  PlanSettings,
  Sheet,
} from './types';
import { DEFAULT_SETTINGS, SEED_ORDERS, SEED_PAPERS } from './seed';
import { buildAutoPlan } from './planner';
import { planSignature, uid } from './geometry';

const STORAGE_KEY = 'gang-imposition-v1';

/** 首次进入：内置示例数据 + 立即生成默认拼版方案 */
function createSeedState(): AppState {
  const orders: Order[] = SEED_ORDERS.map((o) => ({ ...o }));
  const papers = SEED_PAPERS.map((p) => ({ ...p }));
  const settings: PlanSettings = { ...DEFAULT_SETTINGS };
  const plan = buildAutoPlan({ orders, papers, settings });
  return { orders, papers, settings, plan };
}

function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createSeedState();
    const data = JSON.parse(raw) as Partial<AppState>;
    if (!Array.isArray(data.orders) || !Array.isArray(data.papers) || !data.settings) {
      return createSeedState();
    }
    const orders = data.orders as Order[];
    const papers = data.papers as AppState['papers'];
    const settings = data.settings as PlanSettings;
    let plan = data.plan ?? null;
    // 输入签名与方案不一致（订单/纸张/咬口/放损变化）时自动重拼
    if (!plan || plan.signature !== planSignature(orders, settings)) {
      plan = buildAutoPlan({ orders, papers, settings });
    }
    return { orders, papers, settings, plan };
  } catch (err) {
    console.warn('读取本地数据失败，改用示例数据', err);
    return createSeedState();
  }
}

class PrintStore {
  state: AppState;
  private listeners = new Set<() => void>();
  private saveTimer: number | null = null;

  constructor() {
    this.state = loadState();
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  getSnapshot = (): AppState => this.state;

  private emit() {
    this.listeners.forEach((fn) => fn());
    this.scheduleSave();
  }

  private scheduleSave() {
    if (this.saveTimer !== null) window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.flush(), 400);
  }

  /** 立即写入 localStorage（页面关闭 / 隐藏时调用） */
  flush() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch (err) {
      console.warn('保存本地数据失败（可能超出容量）', err);
    }
  }

  private setState(patch: Partial<AppState>) {
    this.state = { ...this.state, ...patch };
    this.emit();
  }

  /** 用当前订单与设置重新跑自动拼版（丢弃手动调整） */
  replan() {
    const { orders, papers, settings } = this.state;
    const plan = buildAutoPlan({ orders, papers, settings });
    this.setState({ plan });
  }

  // —— 订单 CRUD：任何订单变化都使旧方案失效并自动重拼 ——
  upsertOrder(order: Order) {
    const exists = this.state.orders.some((o) => o.id === order.id);
    const orders = exists
      ? this.state.orders.map((o) => (o.id === order.id ? order : o))
      : [...this.state.orders, order];
    const plan = buildAutoPlan({ orders, papers: this.state.papers, settings: this.state.settings });
    this.setState({ orders, plan });
  }

  deleteOrder(id: string) {
    const orders = this.state.orders.filter((o) => o.id !== id);
    const plan = buildAutoPlan({ orders, papers: this.state.papers, settings: this.state.settings });
    this.setState({ orders, plan });
  }

  toggleIncluded(id: string) {
    const orders = this.state.orders.map((o) =>
      o.id === id ? { ...o, included: !o.included } : o,
    );
    const plan = buildAutoPlan({ orders, papers: this.state.papers, settings: this.state.settings });
    this.setState({ orders, plan });
  }

  /** 恢复内置示例数据与默认设置 */
  resetSeed() {
    this.state = createSeedState();
    this.emit();
    this.flush();
  }

  // —— 拼版设置：换纸张 / 换咬口边 / 燃放损率都立即重新拼 ——
  updateSettings(patch: Partial<PlanSettings>) {
    const settings: PlanSettings = { ...this.state.settings, ...patch };
    const plan = buildAutoPlan({ orders: this.state.orders, papers: this.state.papers, settings });
    this.setState({ settings, plan });
  }

  // —— 手动版面编辑（不重拼，只改方案并标记 manual） ——
  private mutateSheet(sheetId: string, fn: (s: Sheet) => Sheet) {
    const plan = this.state.plan;
    if (!plan) return;
    const sheets = plan.sheets.map((s) => (s.id === sheetId ? fn(s) : s));
    this.setState({ plan: { ...plan, sheets, manual: true } });
  }

  movePlacement(sheetId: string, placementId: string, x: number, y: number) {
    this.mutateSheet(sheetId, (s) => ({
      ...s,
      placements: s.placements.map((p) =>
        p.id === placementId ? { ...p, x, y } : p,
      ),
    }));
  }

  /** 旋转小件：绕中心转 90°；订单不允许旋转时由 UI 层阻止 */
  rotatePlacement(sheetId: string, placementId: string) {
    this.mutateSheet(sheetId, (s) => ({
      ...s,
      placements: s.placements.map((p) => {
        if (p.id !== placementId) return p;
        const newW = p.h;
        const newH = p.w;
        return {
          ...p,
          rotated: !p.rotated,
          w: newW,
          h: newH,
          x: Math.round((p.x + (p.w - newW) / 2) * 100) / 100,
          y: Math.round((p.y + (p.h - newH) / 2) * 100) / 100,
        };
      }),
    }));
  }

  addCutLine(sheetId: string, axis: CutLine['axis'], pos: number) {
    const line: CutLine = { id: uid('cl'), axis, pos: Math.round(pos * 100) / 100, kind: 'manual' };
    this.mutateSheet(sheetId, (s) => ({ ...s, cutLines: [...s.cutLines, line] }));
    return line.id;
  }

  moveCutLine(sheetId: string, lineId: string, pos: number) {
    this.mutateSheet(sheetId, (s) => ({
      ...s,
      cutLines: s.cutLines.map((l) => (l.id === lineId ? { ...l, pos } : l)),
    }));
  }

  removeCutLine(sheetId: string, lineId: string) {
    this.mutateSheet(sheetId, (s) => ({
      ...s,
      cutLines: s.cutLines.filter((l) => l.id !== lineId),
    }));
  }
}

export const store = new PrintStore();

// 页面关闭 / 切后台时把最新拖拽结果落盘
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => store.flush());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') store.flush();
  });
}

/** 订阅整个应用状态（状态引用在每次 action 后更换） */
export function useAppState(): AppState {
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}
