// 全局数据模型 —— 所有尺寸单位均为毫米（mm），坐标原点为纸张左上角，x 向右、y 向下。

/** 咬口所在的纸边 */
export type Side = 'top' | 'bottom' | 'left' | 'right';

/** 纸张规格 */
export interface PaperSize {
  id: string;
  /** 例如“大度对开” */
  name: string;
  /** 纸张宽度（mm） */
  widthMm: number;
  /** 纸张高度（mm） */
  heightMm: number;
  /** 咬口宽度（mm）：机器夹爪占用的空白边 */
  gripperMm: number;
  /** 规格分组，如 全开 / 对开 / 四开 / A 系列 */
  group: string;
}

export type Category = '名片' | '不干胶' | '吊牌' | '卡片' | '其他';

/** 客户订单 */
export interface Order {
  id: string;
  /** 订单编号，如 DD261201-01 */
  code: string;
  /** 客户名称 */
  customer: string;
  /** 产品名称，如“商务名片” */
  product: string;
  category: Category;
  /** 成品尺寸宽（mm） */
  widthMm: number;
  /** 成品尺寸高（mm） */
  heightMm: number;
  /** 订单数量（成品件数） */
  quantity: number;
  /** 每边出血（mm） */
  bleedMm: number;
  /** 是否允许旋转 90° 摆放 */
  rotateAllowed: boolean;
  /** 是否纳入当前拼版批次 */
  included: boolean;
  note?: string;
}

/** 版面上的一个小件（一个副本，含出血框）。
 *  只存几何与引用；订单文字信息一律通过 orderId 关联订单表，
 *  订单/设置变化会触发整版重拼，因此引用始终有效，也节省 localStorage。 */
export interface Placement {
  id: string;
  orderId: string;
  /** 该订单内的序号，1..quantity 为正品，其后为放损 */
  seq: number;
  /** 该副本是否为放损（超出订单数量的多拼副本） */
  waste: boolean;
  /** 该副本是否被旋转了 90°（仅 rotateAllowed 的订单可能为 true） */
  rotated: boolean;
  // —— 版面几何：出血框（含四周出血），纸张坐标系 mm ——
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 裁切线：一律为从纸张一边直通另一边的通长线 */
export interface CutLine {
  id: string;
  /** h = 水平线，pos 表示 y；v = 竖直线，pos 表示 x */
  axis: 'h' | 'v';
  pos: number;
  /** auto = 自动拼版生成；manual = 用户手动添加/拖动 */
  kind: 'auto' | 'manual';
}

/** 一张大纸（一个印张）的拼版结果 */
export interface Sheet {
  id: string;
  paperId: string;
  /** 印张序号，从 1 开始 */
  index: number;
  placements: Placement[];
  cutLines: CutLine[];
  /** 自动排版时的全局列宽 / 行高序列（mm），用于网格与对齐参考 */
  colWidths: number[];
  rowHeights: number[];
  /** 网格在纸张坐标系中的原点 */
  originX: number;
  originY: number;
}

/** 拼版设置 */
export interface PlanSettings {
  paperId: string;
  gripperSide: Side;
  /** 放损率，如 0.05 表示在订单数量外多拼 5% */
  wasteRate: number;
}

/** 整批订单的拼版方案（含全部印张） */
export interface Plan {
  /** 输入签名：订单 / 纸张 / 设置变化后自动重拼 */
  signature: string;
  settings: PlanSettings;
  sheets: Sheet[];
  createdAt: number;
  /** 用户是否手动调整过版面 */
  manual: boolean;
  /** 排版过程中的警告（如某件大于可印区域） */
  warnings: string[];
  /** 各策略对比出的最少印张数等元信息 */
  meta: {
    strategies: { name: string; sheets: number; utilization: number }[];
    chosenStrategy: string;
  };
}

/** 浏览器持久化的全部数据 */
export interface AppState {
  orders: Order[];
  papers: PaperSize[];
  settings: PlanSettings;
  plan: Plan | null;
}
