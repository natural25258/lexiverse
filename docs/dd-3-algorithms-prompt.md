# 词境 LexiVerse — 详细设计（三）：算法与 Prompt

> 版本：v1.0-draft · 日期：2026-09-05 · 依据：SRS v1.2 / HLD v1.1 / DD-一 / DD-二
> 已锁定决策：R1 只存实战记录 / R2 错题一键复习 quality=1 / R3 复盘原文默认折叠

---

## 1. SM-2 三档算法（Sm2Service）

### 1.1 输入输出

```
输入：easiness ∈ [1.3, 2.8]（当前难度系数）
     intervalDays（当前间隔天数）
     reps（连续正确次数）
     quality ∈ {5, 3, 1}（记得牢 / 模糊 / 忘了）
输出：新 easiness / intervalDays / reps / nextReviewDate / status
```

### 1.2 伪代码

```
function sm2(easiness, interval, reps, quality):
    # ① 难度系数更新（SM-2 原版公式）
    easiness = clamp(easiness + (0.1 - (5-q)*(0.08+(5-q)*0.02)), 1.3, 2.8)
              # q=5: +0.10 | q=3: -0.02 | q=1: -0.14

    # ② 间隔计算（三档分支）
    if quality == 5:            # 记得牢
        reps = reps + 1
        interval = 1            if reps == 1
                 = 3            if reps == 2
                 = round(prev_interval * easiness)  否则
    elif quality == 3:          # 模糊：间隔缩短 40%，reps 保守 +0
        interval = max(1, round(interval * 0.6))
        reps = max(1, reps)     # 不清零，但也不增长
    else:                       # 忘了（quality=1）
        interval = 1
        reps = 0                # 全部重置，明日再来

    # ③ 状态流转
    status = 2 if quality <= 2              # 待巩固
           = 3 if interval >= 21 and reps >= 4   # 已掌握
           = 1                                # 学习中

    return (easiness, interval, reps, today + interval days, status)
```

### 1.3 边界测试用例（单元测试）

| 用例 | 输入 (e,i,r,q) | 期望输出 | 考察点 |
|------|----------------|----------|--------|
| T1 新词首答记得牢 | (2.5, 0, 0, 5) | e=2.6, i=1, r=1, 明日复习, status=1 | 初始路径 |
| T2 二连记得牢 | (2.6, 1, 1, 5) | i=3, r=2 | 第二档间隔 |
| T3 滚雪球 | (2.7, 3, 2, 5) | i=round(3×2.7)=8, r=3 | 乘法增长 |
| T4 模糊缩短 | (2.5, 10, 3, 3) | i=6, r=3, e=2.48 | 0.6 系数、reps 不涨 |
| T5 忘记重置 | (2.5, 30, 5, 1) | i=1, r=0, e=2.36, status=2 | 全重置 |
| T6 掌握判定 | (2.6, 22, 4, 5) | i≥21 → status=3 | 已掌握门槛 |
| T7 难度下限 | (1.35, 1, 0, 1) | e=1.3（clamp 不越界） | 边界保护 |
| T8 长期间隔逼近 | (2.8, 60, 6, 5) | i=168 | 大数稳定 |

> 错题一键复习（R2）直接走 quality=1 分支：无论该词之前进度如何，明日重置复习。

---

## 2. 命中校验算法（词干匹配）

### 2.1 规则

```
命中判定：对文章全文提取所有英文词元（token），逐个做词干还原，
        目标词也还原词干，两者集合有交集即命中。

stem(token):
    t = lowercase(token)
    ies → y            (studies → study)
    (非 ss 的) es → 去es  (boxes → box)
    (非 ss 的) s → 去s   (advocates → advocate)
    ing → 去ing          (advocating → advocat，容错)
    ed → 去ed            (deteriorated → deteriorat)
    否则原样
```

### 2.2 测试用例

| 用例 | 目标词 | 文中出现 | 期望 |
|------|--------|----------|------|
| H1 | advocate | advocated | ✅命中 |
| H2 | study | studies | ✅命中（ies→y） |
| H3 | deteriorate | deterioration | ⚠️ **不命中**（tion 后缀不还原） |
| H4 | resilience | resilient | ⚠️ 不命中（词干不同） |
| H5 | less | careless | ❌ 不误命中（s 不剥） |
| H6 | run | running | ✅ 命中（ing 容错） |

### 2.3 H3/H4 的处理决策

严格词干无法覆盖 `tion`/`ent` 等派生后缀，两个方案：

- **方案甲（采用）**：Prompt 层补偿——生成要求已写明"允许常规词形变化（时态/复数）"，H3 类词形由 Prompt 约束"尽量原形出现"兜底；校验报告里把"未命中词"展示给用户但不阻断文章发布（软校验）
- 方案乙：引入 Snowball 语言学词干库，覆盖更多后缀——但会把 resilience/resilient 判为不同（本来就该不同），且中文用户生词多为动词原形收录，收益有限

> 结论：命中校验定位是**质量仪表盘**（hit_ratio 落库、复盘可看），不是硬门槛；<0.8 触发自动重试一次，仍低于 0.8 则照常发布并标记。这与 WordLearn 实测行为一致（本地模型 4/5 命中、DeepSeek 全命中）。

---

## 3. 探索模式抽词算法

### 3.1 流程

```
输入：user, difficulty（四档或CUSTOM）, count=15~20（默认18）
1. 取该用户自定义词库（若 CUSTOM）或内置词库该档全集 S
2. 排除集 E = user 已收录词（含软删除，防重复收录体验）
         ∪ 探索模式近 30 天已抽取词（gen_task.explore_config 递归汇总）
         ∪ 用户 status=3 已掌握词
3. 候选池 C = S - E
4. 若 |C| < count：放宽——只排除"已收录"，重抽
5. 均匀随机抽样 count 个（SQL: ORDER BY RAND() LIMIT n，词库≤5000 规模无性能问题）
6. 输出词列表 → 进入生成流水线（与选词模式共用）
```

### 3.2 测试用例

| 用例 | 场景 | 期望 |
|------|------|------|
| E1 | 全新用户 + CET6 | 18 词均不在内置黑名单、无重复 |
| E2 | 已收录 200 词用户 | 抽样不含这 200 词 |
| E3 | 连续探索 5 次 | 30 天内不重抽（除非池不足） |
| E4 | 自定义词库 30 词但已收录 25 | 池=5 < count → 放宽只排除已收录 → 仍不足则报错提示"词库词量不足，请补充词库或换难度档" |
| E5 | CUSTOM 但用户没上传过词库 | 40001 参数错误，提示上传入口 |

---

## 4. 三层释义策略调用时序（DictService）

```
GET /api/dict/{word}
   │
   ├─① dict_cache 命中（word_text 唯一键）→ 直接返回 {en, cn}
   │
   ├─② 未命中 → 并行发起：
   │     线程A: 免费词典API（en_definition，超时3s，失败置null）
   │     线程B: syllabus_word 查内置词库（任意档，取 cn 定义）
   │
   ├─③ cn 仍为空 → LLM 生成（cn_def_v1 模板，≤80字）
   │
   ├─④ 写入 dict_cache（en/cn 各自独立可为 null）→ 返回
   │
   └─ 防抖：user+word 维度 1s 冷却（内存 ConcurrentHashMap 即可，MVP 不引 Redis）

并发细节：②两线程用 CompletableFuture.allOf 汇合，总耗时 = max(API, DB) ≈ 300ms；
        ③LLM 仅冷词首次触发（~2s + 一次几分厘成本），同词后续全走缓存。
```

---

## 5. Prompt 详细设计（产品体验的上限）

### 5.1 文章+出题一体 Prompt（article_quiz_v2，替换原型 v1）

````text
你是一位资深英语考试命题专家，曾参与{difficulty}考试的阅读理解命题。
请根据目标词汇创作一篇文章并命题。

【文章要求】
1. 主题自选（科技/社会/教育/环境/文化等），风格模仿{difficulty}真题阅读文章：
   - CET4/CET6：说明文或议论文，句式有一定复杂度，含从句嵌套
   - KAOYAN：论证严谨，句长明显更长，可含抽象概念
   - TOEFL：学术性说明文，逻辑连接词丰富
2. 必须包含全部目标词汇，允许时态/复数等常规词形变化（词根可辨认），禁止堆砌：
   {words}
3. 难度 {difficulty}，正文约 {length} 词，每个目标词出现 1~2 次
4. 目标词出现的句子，句式应有一定复杂度（从句/被动/插入语），模拟真题语境

【命题要求（核心：真题式干扰项设计）】
5. 出 {quizCount} 道四选一单选题，其中至少 {targetQuizCount} 道考察目标词
6. 正确选项与原文表述必须构成【同义改写关系】：意思相同但用词/句式不同，
   禁止直接抄原文原句作为正确选项
7. 干扰项设计规范：
   - 至少 1 个干扰项使用【原词复现】陷阱：包含原文词眼但语义错误或偷换概念
   - 至少 1 个干扰项为【过度推断】：超出原文信息范围
   - 干扰项之间不可互相矛盾到一眼排除
8. 每题标注 evidence：从正文逐字摘录能支撑答案的句子
9. 每题标注 relatedWords：该题考察的目标词（数组，可为空）

【输出（严格 JSON，不加任何多余文本）】
{"title":"文章标题",
 "passage":"正文",
 "questions":[
   {"stem":"题干",
    "options":[{"key":"A","text":"..."},{"key":"B","text":"..."},
               {"key":"C","text":"..."},{"key":"D","text":"..."}],
    "answer":"B",
    "evidence":"原文定位句（逐字）",
    "relatedWords":["resilience"],
    "explanation":"解析：说明正确项如何同义改写原文、各干扰项错在哪"}]}

【自查后再输出】目标词全部出现；evidence 逐字来自正文；正确项非原文原句；
JSON 合法且 answer 与 options 匹配。
````

### 5.2 模板参数注入表

| 占位符 | 来源 | 默认值 |
|--------|------|--------|
| {difficulty} | user.difficulty | CET6 |
| {words} | 选词列表（词+释义，待复习词在前） | - |
| {length} | sys_config | 350 |
| {quizCount} | 固定 | 5 |
| {targetQuizCount} | 固定 | 3 |

### 5.3 重试策略（Prompt 不变，参数微调）

```
第1次：标准参数（quizCount=5, length=350）
第2次（hit<0.8 或 JSON 解析失败）：
   - JSON 失败 → 附加指令"请只输出合法 JSON，不要任何解释文字"，temperature 降到 0.5
   - 命中不足 → Prompt 中目标词列表加粗强调"以下词本轮缺失，务必全部编入"
第3次仍失败 → 任务 FAILED，error_msg 落库，前端展示重试按钮
```

### 5.4 中文释义 Prompt（cn_def_v1，已入库）

```
用不超过80字解释英语单词 {word} 的中文释义，格式：词性. 释义。只输出释义本身。
```

### 5.5 模型输出校验（服务端硬校验，不信 LLM 自觉）

```
收到 LLM 响应后：
1. 剥离 <think> 标签（deepseek-reasoner 兼容）与 markdown 代码围栏
2. JSON 解析失败 → 走 5.3 重试
3. 解析成功 → 逐项校验：
   options 恰好 4 个且 key 唯一 / answer ∈ options keys
   evidence 在 passage 中能找到（字符串包含，忽略首尾空白）
   questions 数量 = quizCount
4. 任一失败 → 记录失败原因，重试
```

---

## 6. 本批待确认点

| # | 问题 | 建议 |
|---|------|------|
| P-Q1 | 出题数固定 5 道、其中 3 道考察目标词，比例合适吗 | 建议 5/3 起步，上线后按用户反馈调 |
| P-Q2 | 命中校验采用"软校验"（低于 0.8 重试一次后照常发布并标记），接受吗 | 建议 accepts——WordLearn 实测 DeepSeek 基本全命中 |
| P-Q3 | 释义并发查询免费API超时 3 秒后放弃英文释义（只显示中文），可接受吗 | 建议 3s（词典慢就让它慢，中文是主信息） |
