# 词境 LexiVerse — 编码阶段注意事项清单（Code Review 基线）

> 来源：2026-09-05 用户编码前评审 · 每批次交付时逐项对照打勾
> 原则：实现健壮性 + 联调效率优先

## 一、后端

- [x] B1 LLM 三层超时与降级：全局总超时 120s，超时任务标 FAILED 不挂起；JSON 解析失败自动重试 1 次（同参数），仍失败返回兜底文案，绝不抛 500 到前端（第三批实测：401×3 重试→FAILED+errorMsg+退款）
- [x] B2 事务一致性：文章+关联词+题目+markSuccess 包裹 TransactionTemplate（第三批）；同步路径扣额后异常退款也已修复
- [ ] B3 额度乐观锁防超卖：`UPDATE user SET daily_quota_used = daily_quota_used + 1 WHERE id=? AND quota_date=今日 AND daily_quota_used < 20`，影响行数=0 返回 40301
- [x] B4 SM-2 交卷即落库：反馈/批量复习时同步事务更新 word + review_log（第四批实测：quality=1 重置 easiness 2.5→1.96、interval=1、明日复习）
- [x] B5 轮询幂等：status 接口返回稳定快照（status/articleId/errorMsg），无中间态撕裂（第三批实测）
- [x] B6 异步线程禁用 AuthContext：RequestContextHolder 是 ThreadLocal，@Async 方法必须显式传 userId 参数（第三批 runAsync 全链路遵守，实测通过）
- [ ] B7 健康检查端点：部署阶段补 /actuator/health（第一批检查发现，第六阶段处理）

## 二、前端

- [ ] F1 auth store 初始化主动请求 /api/auth/me 验证 token，非空即放行
- [ ] F2 generate store 刷新恢复：onMounted 拉历史任务恢复进行中任务的轮询
- [ ] F3 点词查词 300ms 防抖 + 请求中禁发新请求
- [ ] F4 计数联动用 computed：manualIds + dueIds 去重合并，超限禁勾
- [ ] F5 底部抽屉：touchstart/touchmove 下拉关闭（仅滚动到顶时）；弹出时 body overflow hidden
- [ ] F6 /words 与 / 用 keep-alive 缓存列表状态；路由懒加载

## 三、联调

- [ ] L1 40101 拦截跳转带 `query.redirect = fullPath`，登录成功回跳原页并重载数据
- [ ] L2 空值契约对齐：wordIds 空数组的语义（400 vs 探索模式）前后端口径一致；时间统一 ISO 8601
- [ ] L3 文件上传：MIME 白名单（csv/xlsx）+ 2MB 校验；解析失败返回结构化行号错误

## 四、非功能

- [ ] N1 word 表 (user_id, next_review_date) 联合索引（仪表盘主查询路径）
- [ ] N2 XSS：词库/导入内容渲染用 v-text，不 v-html 原文
- [ ] N3 日志脱敏：不打印 token 全文与完整文章正文（截 100 字）

## 五、异常场景自测清单（每批交付时勾选）

| 场景 | 期望行为 |
|------|----------|
| LLM 超时/返回非法 JSON | ✅ 重试 1 次 → 仍失败任务 FAILED + 前端可重试，无 500（401 实测） |
| 额度用尽（20/20） | 40301 分支与 B3 乐观锁同路径（第一批已验），待联调复测 |
| 并发双击发起生成 | ✅ 乐观锁保证只成功一次，另一次 40302（实测） |
| 生词本为空 + 探索模式 | ✅ 探索不依赖生词本，CET6 实测 SUCCESS（hitRatio 0.833） |
| token 过期操作任意接口 | 40101 + redirect 跳登录 + toast |
| 导入文件全为格式错误 | 结构化错误行返回，无半截数据入库 |
| 自定义词库 < 5 词 | 明确报错引导，不静默失败 |
| 刷新页面时任务进行中 | 重进生成中心恢复轮询 |

## 六、编码批次与顺序（DD-4 既定，融入本清单）

1. schema_v2 建库 + Auth 模块（B3 乐观锁在本批落地 UserMapper）
2. Word + Dict 模块（L3 结构化导入、三层释义）
3. Generate 模块（B1/B2/B5、探索抽词、出题 Prompt v2）
4. Article/Quiz 模块（B4、批量复习、答案保密）
5. Vue 前端全部页面（F1~F6、L1）
