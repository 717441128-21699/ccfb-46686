# 拼版通 · 小印刷厂合版拼版工具

面向名片、不干胶标签、吊牌等小活的网页拼版工具：把多个客户的订单自动拼到同一张大纸上，
支持手动拖动调整、通长裁切线绘制、实时规则校验标红，并输出每张纸的订单明细与印刷作业单。

技术栈：**TypeScript + React 18 + Vite**，拼版图用 **Canvas 2D** 绘制，数据保存在浏览器
`localStorage`（键 `gang-imposition-v1`），无后端、无外部网络依赖。

## 运行

```bash
npm install
npm run dev        # 开发服务器（默认 5173，被占用时自动顺延）
npm run build      # 类型检查 + 生产构建到 dist/
npm run preview    # 以生产构建启动预览（127.0.0.1:4173）
```

首次打开自动载入内置示例：**36 个订单**（名片 8、不干胶 12、吊牌 9、卡片 7）和
**7 种纸张**（大度/正度全开、对开、四开、A2、A3，含各自咬口宽度），并立即生成默认拼版方案。
订单页右上角「恢复示例数据」可随时还原。

## 三个页面（Hash 路由）

| 路由 | 页面 | 功能 |
| --- | --- | --- |
| `#/orders` | 订单列表 | 订单增删改、搜索、类别筛选、纳入/排除拼版开关；统计订单数、总量、当前方案印张数 |
| `#/impose` | 拼版工作台 | 选纸张、选咬口边（上/下/左/右）、放损率；自动拼版；Canvas 拖拽微调；裁切线增删拖；实时规则检查；换纸用量对比；印张标签切换 |
| `#/print` | 印刷单 | 作业单抬头与参数、总量汇总、逐订单数量核对（正品/放损/分布印张、足量标记）、每张纸的 SVG 缩略图与订单明细；可浏览器打印/另存 PDF（A4 横向打印样式） |

## 业务规则（全部在 `src/geometry.ts` 的 `validateSheet` 中强制执行）

1. **不重叠**：任意两个小件的**出血框**（成品尺寸 + 四周出血）不得有正面积重叠，边贴合允许；
2. **咬口留白**：咬口所在纸边 `gripperMm` 宽的条带内不得放入任何小件（含出血）；
3. **通长裁切线**：每条裁切线都是从纸的一边直通另一边的直线（`CutLine { axis: 'h'|'v', pos }`，
   渲染与校验都横跨整张纸）；裁切线不得从任何小件内部穿过，且每个小件的四条边必须对齐某条
   裁切线或纸边（容差 0.8mm），保证「一刀一刀切到底」；
4. **数量与放损**：每订单实拼正品数 ≥ 订单数量；超出部分（`ceil(quantity × 放损率)`）的副本
   标记 `waste=true`，界面与印刷单中标为「放损」；
5. **旋转权限**：`rotateAllowed=false` 的订单（竖版名片、方向固定的吊牌、圆形贴等）在自动排版、
   手动旋转按钮、快捷键 `R` 中都不允许旋转；校验器对违规旋转直接报 `rotation`。

拖动 / 改线后校验在每次渲染时重算：违规小件立即红底红框 + `!` 角标，印张标签出现红点，
右栏「规则检查」逐条给出中文原因（含订单号、重叠面积、坐标等），点击原因可定位到对应小件。

## 自动拼版算法（`src/planner.ts`）

- 采用**全局通长网格模型**：每张印张维护一组列宽 `colWidths` 与行高 `rowHeights`，
  网格单元 `(c,r)` 尺寸恰为 `colWidths[c] × rowHeights[r]`，每个小件（含出血）恰好占一个同尺寸单元。
  因而自动方案天然满足不重叠、咬口外布置、四边对齐通长切线。
- 逐订单按数量展开副本（正品 + 放损），为每个订单选择允许的朝向（不可转订单只有一个方向）；
  在所有已建印张中用「最佳适应 + 最小网格增长」评估追加同宽列 / 同高行的块大小
  （`evaluate` 对每个候选列数解析最小行数，O(列数)），新列与已有行、新行与已有列交叉出的
  同尺寸单元会被后续订单复用；一张纸放不下时按最大块装满并自动开新纸。
- 跑 **3 种排序策略**（最长边降序 / 面积降序 / 清单原序），取印张数最少、并列取利用率最高的方案
  （`buildAutoPlan`，策略对比显示在工作台右栏）。
- 切换纸张 / 咬口边 / 放损率 / 订单任何变化都会按输入签名（`planSignature`）自动重拼；
  手动拖动或改线只改当前方案并标记 `manual`，「重新自动拼版」可丢弃手动调整重算。
- `comparePapers` 对 7 种纸张分别估算印张数与利用率，显示在左栏供选纸决策。

内置数据下默认（大度对开 889×597、下边咬口 12mm、放损 5%）约 **101 张**、
版面利用率约 **83%**，全部 28 种「纸张 × 咬口边」组合的自动方案均通过全部规则校验。

## 代码结构

```
src/
  types.ts                 数据模型（Order / PaperSize / Plan / Sheet / Placement / CutLine）
  seed.ts                  36 个示例订单、7 种纸张、类别配色、咬口文案
  geometry.ts              几何工具、咬口/内容区、吸附、规则校验 validateSheet、签名、刀线生成
  planner.ts               网格拼版引擎、三策略优选、换纸对比、订单汇总 aggregateByOrder
  store.ts                 外部 store（useSyncExternalStore）+ localStorage 防抖持久化与编辑动作
  App.tsx / main.tsx       Hash 路由与入口（DEV 下暴露 window.__gang.store 供自动化）
  components/
    LayoutCanvas.tsx       Canvas 渲染 + 指针拖拽/吸附/手柄/标尺/红标
    OrderFormModal.tsx     订单新增/编辑表单与校验
    ui.tsx                 Button / Modal / Badge / Toggle / Field 等基础组件
  pages/
    OrdersPage.tsx         订单列表页
    ImpositionPage.tsx     拼版工作台
    PrintPage.tsx          印刷单（含 SVG 印张缩略图与打印样式）
  styles.css               全部样式与响应式 / 打印样式
scripts/
  smoke.ts                 引擎冒烟：28 组合全规则校验 + 数量/放损/旋转/破坏检测
  browser-check.mjs        Playwright + 本机 Chrome 的三页端到端检查
  preview-check.mjs        生产构建预览的 DOM 冒烟
```

## 验证

- `npm run build`：`tsc --noEmit` 严格模式 + Vite 构建通过。
- 引擎冒烟（用 esbuild 打包后 node 运行）：
  `./node_modules/.bin/esbuild scripts/smoke.ts --bundle --platform=node --format=esm --outfile=scripts/smoke.mjs && node scripts/smoke.mjs`
  —— 全部检查通过：默认方案 101 张 0 问题；7 纸 × 4 咬口边全部合法；数量/放损/旋转约束正确；
  人为制造拖动、压咬口、重叠、违规旋转均被检出。
- 浏览器端到端（需本机安装 Google Chrome；`playwright-core` 已在 devDependencies）：
  先 `npm run dev`（默认 5173，被占用时 Vite 会顺延，以启动日志端口为准），再运行
  `BASE=http://127.0.0.1:<实际端口> node scripts/browser-check.mjs`
  —— 覆盖三页渲染、真实鼠标拖拽标红（9 条原因）、键盘微调、换 A3 重拼 430 张、
  印刷单 430 张明细、新增订单、localStorage 持久化与刷新保留，控制台 0 错误。
  生产构建预览可用 `node scripts/preview-check.mjs`（默认 `http://127.0.0.1:4173`，先 `npm run preview`）。
