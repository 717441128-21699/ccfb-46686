import type { Order, PaperSize, PlanSettings } from './types';

/**
 * 内置纸张规格（mm）。
 * 大度/正度为国内印刷常用全张尺寸，对开/四开为常见裁切规格，A 系列为办公常用。
 * gripperMm 为咬口宽度（机器夹爪留白）。
 */
export const SEED_PAPERS: PaperSize[] = [
  { id: 'p-dadui', name: '大度对开 889×597', widthMm: 889, heightMm: 597, gripperMm: 12, group: '对开' },
  { id: 'p-zhengkai', name: '正度全开 787×1092', widthMm: 787, heightMm: 1092, gripperMm: 12, group: '全开' },
  { id: 'p-dakai', name: '大度全开 889×1194', widthMm: 889, heightMm: 1194, gripperMm: 14, group: '全开' },
  { id: 'p-dasi', name: '大度四开 597×444', widthMm: 597, heightMm: 444, gripperMm: 10, group: '四开' },
  { id: 'p-zhengdui', name: '正度对开 787×546', widthMm: 787, heightMm: 546, gripperMm: 12, group: '对开' },
  { id: 'p-a2', name: 'A2 420×594', widthMm: 420, heightMm: 594, gripperMm: 8, group: 'A 系列' },
  { id: 'p-a3', name: 'A3 297×420', widthMm: 297, heightMm: 420, gripperMm: 6, group: 'A 系列' },
];

/**
 * 示例订单：一家小印刷厂的一批真实感小活（共 36 个订单）。
 * 尺寸均为成品尺寸（mm），bleedMm 为每边出血。
 * rotateAllowed=false 的订单（带方向的竖版名片 / 吊牌 / 圆形贴）
 * 在自动拼版与手动旋转中都不允许转。
 */
export const SEED_ORDERS: Order[] = [
  // —— 名片（横版标准 90×54，出血 2~3） ——
  { id: 'o01', code: 'MD-2611-001', customer: '恒生装饰工程', product: '铜版纸名片（双面）', category: '名片', widthMm: 90, heightMm: 54, quantity: 150, bleedMm: 2, rotateAllowed: true, included: true },
  { id: 'o02', code: 'MD-2611-002', customer: '李记牛肉面馆', product: '覆膜名片', category: '名片', widthMm: 90, heightMm: 54, quantity: 100, bleedMm: 2, rotateAllowed: true, included: true },
  { id: 'o03', code: 'MD-2611-003', customer: '晨曦教育咨询', product: '特种纸名片', category: '名片', widthMm: 90, heightMm: 54, quantity: 200, bleedMm: 2, rotateAllowed: true, included: true },
  { id: 'o04', code: 'MD-2611-004', customer: '远达物流', product: '商务名片', category: '名片', widthMm: 90, heightMm: 54, quantity: 200, bleedMm: 2, rotateAllowed: true, included: true },
  { id: 'o05', code: 'MD-2611-005', customer: '悦己美甲工作室', product: '圆角名片', category: '名片', widthMm: 90, heightMm: 54, quantity: 100, bleedMm: 3, rotateAllowed: true, included: true },
  { id: 'o06', code: 'MD-2611-006', customer: '宏图汽修连锁', product: '名片', category: '名片', widthMm: 90, heightMm: 54, quantity: 150, bleedMm: 2, rotateAllowed: true, included: true },
  // 竖版名片，方向固定，不允许旋转
  { id: 'o07', code: 'MD-2611-007', customer: '云栖茶舍', product: '竖版茶艺名片', category: '名片', widthMm: 54, heightMm: 90, quantity: 100, bleedMm: 2, rotateAllowed: false, included: true },
  { id: 'o08', code: 'MD-2611-008', customer: '墨白摄影工作室', product: '竖版摄影师名片', category: '名片', widthMm: 54, heightMm: 90, quantity: 100, bleedMm: 2, rotateAllowed: false, included: true },

  // —— 不干胶标签（多种尺寸） ——
  { id: 'o09', code: 'BQ-2611-010', customer: '鲜果时光水果店', product: '水果盒封口贴 60×40', category: '不干胶', widthMm: 60, heightMm: 40, quantity: 400, bleedMm: 2, rotateAllowed: true, included: true },
  { id: 'o10', code: 'BQ-2611-011', customer: '鲜果时光水果店', product: '苹果标签 40×30', category: '不干胶', widthMm: 40, heightMm: 30, quantity: 600, bleedMm: 1.5, rotateAllowed: true, included: true },
  { id: 'o11', code: 'BQ-2611-012', customer: '百草堂药房', product: '药品价签 50×30', category: '不干胶', widthMm: 50, heightMm: 30, quantity: 300, bleedMm: 1.5, rotateAllowed: true, included: true },
  { id: 'o12', code: 'BQ-2611-013', customer: '百草堂药房', product: '处方药提示贴 70×50', category: '不干胶', widthMm: 70, heightMm: 50, quantity: 200, bleedMm: 2, rotateAllowed: true, included: true },
  { id: 'o13', code: 'BQ-2611-014', customer: '甜心烘焙坊', product: '蛋糕贴纸 80×60', category: '不干胶', widthMm: 80, heightMm: 60, quantity: 300, bleedMm: 2, rotateAllowed: true, included: true },
  { id: 'o14', code: 'BQ-2611-015', customer: '甜心烘焙坊', product: '圆形徽章贴 Ø50', category: '不干胶', widthMm: 50, heightMm: 50, quantity: 300, bleedMm: 2, rotateAllowed: false, included: true },
  { id: 'o15', code: 'BQ-2611-016', customer: '匠心实木家具', product: '产品合格证标签 100×70', category: '不干胶', widthMm: 100, heightMm: 70, quantity: 200, bleedMm: 3, rotateAllowed: true, included: true },
  { id: 'o16', code: 'BQ-2611-017', customer: '匠心实木家具', product: '条码资产标签 60×40', category: '不干胶', widthMm: 60, heightMm: 40, quantity: 200, bleedMm: 2, rotateAllowed: true, included: true },
  { id: 'o17', code: 'BQ-2611-018', customer: '清雅茶叶', product: '茶叶罐标签 90×60', category: '不干胶', widthMm: 90, heightMm: 60, quantity: 200, bleedMm: 2, rotateAllowed: true, included: true },
  { id: 'o18', code: 'BQ-2611-019', customer: '母婴优选', product: '奶瓶品牌贴 45×45', category: '不干胶', widthMm: 45, heightMm: 45, quantity: 300, bleedMm: 1.5, rotateAllowed: false, included: true },
  { id: 'o19', code: 'BQ-2611-020', customer: '兄弟烧烤摊', product: '外卖封口贴 100×40', category: '不干胶', widthMm: 100, heightMm: 40, quantity: 500, bleedMm: 2, rotateAllowed: true, included: true },
  { id: 'o20', code: 'BQ-2611-021', customer: '绿源有机蔬菜', product: '蔬菜包装贴 120×80', category: '不干胶', widthMm: 120, heightMm: 80, quantity: 250, bleedMm: 3, rotateAllowed: true, included: true },

  // —— 吊牌（带挂孔方向，多数不允许旋转） ——
  { id: 'o21', code: 'DP-2611-022', customer: '锦裳服装', product: '女装吊牌 40×90（竖）', category: '吊牌', widthMm: 40, heightMm: 90, quantity: 300, bleedMm: 2, rotateAllowed: false, included: true },
  { id: 'o22', code: 'DP-2611-023', customer: '锦裳服装', product: '男装长款吊牌 50×110', category: '吊牌', widthMm: 50, heightMm: 110, quantity: 200, bleedMm: 2, rotateAllowed: false, included: true },
  { id: 'o23', code: 'DP-2611-024', customer: '童趣玩具', product: '玩具吊牌 60×80', category: '吊牌', widthMm: 60, heightMm: 80, quantity: 250, bleedMm: 3, rotateAllowed: false, included: true },
  { id: 'o24', code: 'DP-2611-025', customer: '童趣玩具', product: '拼图方形吊牌 70×70', category: '吊牌', widthMm: 70, heightMm: 70, quantity: 200, bleedMm: 2, rotateAllowed: true, included: true },
  { id: 'o25', code: 'DP-2611-026', customer: '金源珠宝', product: '首饰小吊牌 25×50', category: '吊牌', widthMm: 25, heightMm: 50, quantity: 400, bleedMm: 1.5, rotateAllowed: false, included: true },
  { id: 'o26', code: 'DP-2611-027', customer: '金源珠宝', product: '翡翠吊牌 35×70', category: '吊牌', widthMm: 35, heightMm: 70, quantity: 200, bleedMm: 2, rotateAllowed: false, included: true },
  { id: 'o27', code: 'DP-2611-028', customer: '步履鞋靴', product: '鞋盒吊牌 55×95', category: '吊牌', widthMm: 55, heightMm: 95, quantity: 250, bleedMm: 2, rotateAllowed: false, included: true },
  { id: 'o28', code: 'DP-2611-029', customer: '暖阳家纺', product: '床品吊牌 80×120', category: '吊牌', widthMm: 80, heightMm: 120, quantity: 150, bleedMm: 3, rotateAllowed: false, included: true },
  { id: 'o29', code: 'DP-2611-030', customer: '清风箱包', product: '箱包吊牌 60×100', category: '吊牌', widthMm: 60, heightMm: 100, quantity: 200, bleedMm: 2, rotateAllowed: false, included: true },

  // —— 其他小卡 / 券 ——
  { id: 'o30', code: 'KP-2611-031', customer: '星耀健身房', product: '健身体验卡 90×54', category: '卡片', widthMm: 90, heightMm: 54, quantity: 200, bleedMm: 2, rotateAllowed: true, included: true },
  { id: 'o31', code: 'KP-2611-032', customer: '星耀健身房', product: '月卡 85.6×54（CR80）', category: '卡片', widthMm: 85.6, heightMm: 54, quantity: 150, bleedMm: 2, rotateAllowed: true, included: true },
  { id: 'o32', code: 'KP-2611-033', customer: '汤姆亲子乐园', product: '入场券 140×70', category: '卡片', widthMm: 140, heightMm: 70, quantity: 300, bleedMm: 3, rotateAllowed: true, included: true },
  { id: 'o33', code: 'KP-2611-034', customer: '书香书店', product: '书签 40×120', category: '卡片', widthMm: 40, heightMm: 120, quantity: 200, bleedMm: 2, rotateAllowed: false, included: true },
  { id: 'o34', code: 'KP-2611-035', customer: '城市咖啡节', product: '咖啡兑换券 120×60', category: '卡片', widthMm: 120, heightMm: 60, quantity: 250, bleedMm: 2, rotateAllowed: true, included: true },
  { id: 'o35', code: 'KP-2611-036', customer: '萌宠驿站', product: '宠物会员卡 86×54', category: '卡片', widthMm: 86, heightMm: 54, quantity: 150, bleedMm: 2, rotateAllowed: true, included: true },
  { id: 'o36', code: 'KP-2611-037', customer: '鸿运婚庆', product: '喜糖盒感谢卡 70×70', category: '卡片', widthMm: 70, heightMm: 70, quantity: 300, bleedMm: 2, rotateAllowed: true, included: true },
];

export const DEFAULT_SETTINGS: PlanSettings = {
  paperId: 'p-dadui',
  gripperSide: 'bottom',
  wasteRate: 0.05,
};

/** 放损率可选档位 */
export const WASTE_RATES = [0, 0.03, 0.05, 0.08, 0.1];

export const CATEGORY_COLORS: Record<string, string> = {
  名片: '#2563eb',
  不干胶: '#0d9488',
  吊牌: '#d97706',
  卡片: '#7c3aed',
  其他: '#64748b',
};

export const GRIPPER_SIDE_LABEL: Record<PlanSettings['gripperSide'], string> = {
  top: '上边（天头）',
  bottom: '下边（地脚）',
  left: '左边（订口）',
  right: '右边（切口）',
};
