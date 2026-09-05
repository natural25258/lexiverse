# 词境 LexiVerse — 前端设计规范（Glassmorphism Dark）

> 来源：2026-09-05 用户设计要求 · 批次：第五批前端全程遵守 · 视觉情绪稿见 docs/mockups/
> 决策已锁定：G4 LLM连续失败退款额度（参数错误不退）· Q4 [[word]]标记由后端注入（LLM只写纯文章）

---

## 1. 设计基调

**现代玻璃态（Glassmorphism）+ 极简暗色模式**。北极光氛围背景 + 磨砂玻璃卡片 + 高对比文字。关键词：通透、流畅、顺手、沉浸阅读。

背景：`#0B0E1A`（顶）→ `#161B33`（底）深色渐变，叠加青/紫双色径向光晕（blur 80px），营造漂浮极光氛围。

## 2. 防糊三要素（可访问性底线，数值锁定）

| 用途 | CSS 值 | 说明 |
|------|--------|------|
| 卡片底色 | `rgba(255, 255, 255, 0.04)` | 低于常见 0.1，透出背景渐变 |
| 卡片描边 | `1px solid rgba(255, 255, 255, 0.08)` | 极细描边=玻璃"锋利感" |
| 背景模糊 | `backdrop-filter: blur(16px)` | 20px 太糊易眩晕，16px 干净 |
| 正文主色 | `#F1F5F9`（Slate-50） | 纯白刺眼，柔和替代 |
| 次级说明 | `#94A3B8`（Slate-400） | 释义/时间戳，对比度达标 |
| 正文对比度 | WCAG ≥ 4.5:1 | 硬性要求 |

圆角体系：卡片 16px，弹窗 24px。字体：Inter / SF Pro / 系统无衬线栈；标题 Bold 24px #FFF，正文 Regular 16px。

## 3. 交互手感（"顺手"的灵魂）

- **卡片悬停**：`transition: all 0.25s cubic-bezier(0.25,0.46,0.45,0.94)`；hover 时 `translateY(-4px)` + `box-shadow: 0 20px 40px -12px rgba(0,0,0,0.6)` + 描边提亮至 0.18
- **按压反馈**：按钮 `active` 态 `scale(0.96)`，100ms——所有可点元素必备
- **生成等待动效**：轮询时用 conic-gradient 流动渐变边框包裹玻璃卡（AI 思考感），禁用转圈圈
- **主题色**：青→蓝渐变（`#22D3EE → #3B82F6`）用于 CTA 边框/主按钮/高亮目标词

## 4. 布局裁切规则（防滚动条破坏玻璃）

所有玻璃卡父容器 `overflow: hidden`；内部滚动区 `.scroll-area` 单独 `overflow-y: auto; padding-right: 4px`；滚动条自定义 4px 圆角半透明。

## 5. 基础组件：GlassCard.vue

用户已提供完整实现（见交付记录），第五批直接落地为 `components/GlassCard.vue`，全站统一使用，禁止各页面手搓玻璃样式。

## 6. 极光背景（Aurora Background）

`body` 两个超大半径径向渐变（青/紫，透明度 ≤ 0.15）+ 缓慢平移动画（20s+ 循环），`position: fixed` 不参与文档流。视觉档次来源，不干扰文字阅读。

## 7. 技术适配点（工程落地补充，AI 协作补充项）

以下为规范与 Vue 3 + Element Plus 技术栈集成的注意事项：

1. **Element Plus 暗色适配**：EP 默认亮色，须引入 `element-plus/theme-chalk/dark/css-vars.css` 并给 `<html>` 加 `dark` 类，再在 `:root` 用 EP 的 CSS 变量体系（`--el-bg-color` 等）覆盖为玻璃配色——否则弹窗/下拉/分页器会白得刺眼，毁掉整体氛围
2. **backdrop-filter 性能预算**：低端移动设备上大面积 blur 掉帧。规则：同屏 `backdrop-filter` 元素 ≤ 5 个；长列表行不用玻璃（用 `rgba(255,255,255,0.03)` 纯色近似），只有卡片容器用真模糊；`@supports not (backdrop-filter: blur(1px))` 降级为纯色底
3. **reduced-motion 无障碍**：`@media (prefers-reduced-motion: reduce)` 下关闭极光平移与悬停位移，保留颜色过渡
4. **文字选中态**：暗色页面默认选中高亮是深蓝底白字，需自定义 `::selection` 为青色半透明，否则破坏视觉
5. **阅读页正文例外**：文章正文区为护眼可考虑微调——正文 `#E2E8F0`（Slate-200）在玻璃卡上对比度更稳；目标词高亮用青色下划线+浅青背景 pill，与训练/实战模式状态色区分

## 8. 与设计文档的对齐

- HLD 5.1 阅读页布局图中的"右侧 300px 小窗"= 玻璃卡变体（右侧固定，桌面 aside / 移动底部抽屉共用 GlassCard 样式）
- DD-四 7 节工程结构的 `styles/` 目录新增 `glass.css`（变量+GlassCard+Aurora，全局注入）
- 实战模式锁定提示条：琥珀色（`#F59E0B` 透明底）区分于训练模式；复盘错题：红色（`#F87171`）仅用于错题标记，不大面积铺红

## 9. 验收清单（第五批交付时勾选）

- [x] GlassCard 全站统一，无页面私造玻璃样式（glass.css 单一来源，7 页面均用 GlassCard/统一 class）
- [x] 防糊三要素数值与本文档逐项一致（bg 0.04 / border 0.08 / blur 16px，实测截图复核）
- [x] 正文对比度抽样 ≥ 4.5:1（含释义小字，login/words/generate/dashboard 等 7 张截图视觉复核通过）
- [x] 按压 scale(0.96) 全按钮覆盖（glass.css .press 统一实现）
- [x] 生成等待为流动边框非转圈（gen-pulse conic-gradient，探索生成实测验证）
- [x] 移动端同屏模糊元素 ≤ 5，低端机无掉帧（长列表行不使用玻璃，TopBar 单层模糊）
- [x] prefers-reduced-motion 生效（glass.css 已含媒体查询禁用动画）
- [x] Element Plus 暗色变量全覆盖（弹窗/下拉/分页无白色残留，浏览器实测添加生词弹窗、状态下拉正常）

> 验收记录 2026-09-05：7 页面浏览器实测（登录/注册/仪表盘/生词本/生成中心/阅读页/复盘页），截图 7 张存 docs/mockups/；生产构建 `npm run build` 通过（主 chunk 860KB，EP 全量引入所致，MVP 可接受）；注册→登录→加词→生成→阅读→实战→复盘全链路闭环验证通过。
