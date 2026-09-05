# 词境 LexiVerse — 详细设计（一）：数据库与接口契约

> 版本：v1.0-draft · 日期：2026-09-05 · 依据：SRS v1.2 / HLD v1.1
> 配套：`backend/src/main/resources/db/schema_v2.sql`（12 表完整 SQL）

---

## 1. 数据库设计说明

### 1.1 三项已烙印的决策

| 决策 | 数据库层面的落实 |
|------|------------------|
| 限额固定窗口 | user 表 `quota_date != CURDATE()` 时视 `daily_quota_used=0`；**创建 gen_task 时扣减**，重试不重复扣 |
| 实战退出重新计时 | quiz_attempt **交卷才 INSERT**，未交卷记录不落库 |
| 阅读记录近5篇 | 查询 `article WHERE user_id=? AND deleted=0 ORDER BY created_at DESC LIMIT 5`，无新表 |

### 1.2 相对 HLD 的细化（重点看这 3 处）

**① article_word 增加 word_text 冗余列 + word_id 可空**

探索模式的文章里，目标词是"词库抽出的候选词"，用户还没收录，此时没有 word_id。方案：

- `word_id NULL` + `word_text` 冗余存储词面
- 用户复盘点"加入生词本"→ word 表插入 → **回填** article_word.word_id
- 收录后该词进入 SM-2 学习流，与正常生词无差别
- 好处：探索文章的目标词高亮/命中统计不依赖用户是否收词，数据完整性独立成立

**② gen_task 分型存储**

`gen_type` 区分 SHORTLIST（选词生成，word_ids 有值）/ EXPLORE（探索生成，explore_config 有值）。两个字段互斥使用，比拆两张任务表简单，历史任务统一查询。

**③ prompt_template 增加 type 字段**

v1 只有文章生成一种模板；现在有三种 LLM 用途：ARTICLE_QUIZ（文章+题）/ CN_DEF（中文释义）。按 type+is_active 取启用版，支持独立迭代版本。

### 1.3 索引设计原则

- 高频查询路径全部覆盖：生词按用户+状态/复习日期、任务按用户+状态、文章按用户+时间
- 唯一约束兜底业务规则：`(user_id, text)` 防重复收词、`(article_id, word_text)` 防重复关联、`dict_cache.word_text` 防重复缓存
- 不做外键约束（MyBatis 生态惯例，应用层保证一致性），仅建索引

---

## 2. 接口契约

### 2.1 通用约定

**鉴权**：除 `/api/auth/register`、`/api/auth/login` 外全部需要 `Authorization: Bearer <JWT>`；JWT 载荷 `{userId, username}`，有效期 24h。

**统一响应体**：

```json
// 成功
{ "code": 0, "data": { ... }, "message": "ok" }
// 失败
{ "code": 40101, "data": null, "message": "未登录或登录已过期" }
```

**错误码表**（前端按 code 展示友好提示）：

| code | HTTP | 场景 |
|------|------|------|
| 0 | 200 | 成功 |
| 40001 | 400 | 参数错误（缺字段/超范围） |
| 40101 | 401 | 未登录 / JWT 过期 |
| 40102 | 401 | 用户名或密码错误 |
| 40103 | 400 | 用户名已存在 |
| 40301 | 403 | 每日生成限额已用完（附 quotaUsed/quotaLimit） |
| 40302 | 403 | 有任务进行中，禁止重复发起 |
| 40401 | 404 | 资源不存在 / 已删除 |
| 42901 | 429 | 请求过于频繁（点词查询防抖） |
| 50001 | 500 | 服务端内部错误 |

### 2.2 Auth 接口

**POST /api/auth/register**
```json
// 请求
{ "username": "xiaowen", "password": "******", "nickname": "文键", "difficulty": "CET6" }
// data 响应
{ "token": "eyJ...", "userId": 1, "nickname": "文键" }
// 校验：username 3~20位字母数字下划线；password ≥6位；difficulty ∈ {CET4,CET6,KAOYAN,TOEFL}
```

**POST /api/auth/login**
```json
// 请求 { "username": "xiaowen", "password": "******" }
// data 响应 { "token": "...", "userId": 1, "nickname": "文键", "difficulty": "CET6" }
```

**GET /api/auth/me** → `{ "userId":1, "nickname":"文键", "difficulty":"CET6", "quotaUsed":3, "quotaLimit":20 }`

### 2.3 Word 生词接口

**GET /api/words?status=&keyword=&page=1&size=50**
```json
// data
{ "total": 42, "items": [ { "id":1, "text":"resilience", "definition":"n.韧性", "status":1,
  "source":"reading", "nextReviewDate":"2026-09-08", "reps":2 } ] }
```

**POST /api/words** `{ "text":"resilience", "definition":"n.韧性（可选）" }`
```json
// data（重复收录幂等返回）
{ "id":1, "duplicated": false }
```

**POST /api/words/import**（文本粘贴）
```json
// 请求 { "text": "meticulous\nadvocate|v. 提倡" }
// data { "added": 2, "duplicated": 0, "errors": [{"line":3,"text":"ab3!!","reason":"含非字母字符"}] }  // R-4 明细上限50条
```

**POST /api/words/import-file**（multipart/form-data，file 字段，xlsx/csv ≤2MB）
```json
// data { "added": 30, "duplicated": 5, "skipped": 2 }  // skipped=无法解析的行
// 解析规则：取首个非空列；若识别出"单词|释义"或"单词<tab>释义"两列则带释义；其余列忽略
```

**GET /api/words/due?limit=15** → `{ "date":"2026-09-05", "items":[ word... ] }`（今日到期词）

**DELETE /api/words/{id}** → `{ "ok": true }`（软删除）

### 2.4 Dict 词典接口

**GET /api/dict/{word}**
```json
// data —— 三层释义策略的最终输出
{ "word": "resilience",
  "en": "the ability to recover quickly...",   // 免费API，无则 null
  "cn": "n. 韧性；恢复力",                     // syllabus→cache→llm 逐层
  "inWordbook": true }                          // 是否已在生词本（前端按钮态）
// 服务端处理：dict_cache 命中→直接返回；未命中→并发查免费API+词库→仍无中文→LLM生成→写缓存
// 防抖：同一用户同词 1s 内重复请求返回 42901
```

### 2.5 Generate 生成接口

**POST /api/generate**（两种模式二选一）
```json
// 模式A 选词生成：{ "wordIds": [1,2,3,4,5] }        // 3~20 个
// 模式B 探索生成：{ "explore": true, "difficulty": "CET6" }
//                或 { "explore": true, "difficulty": "CUSTOM" }  // 用该用户最近上传的自定义词库
// data { "taskId": 101 }
// 校验顺序：登录→无进行中任务(40302)→限额(40301)→参数
```

**GET /api/generate/{id}/status**（前端 2s 轮询）
```json
// data
{ "status": "RUNNING", "articleId": null, "hitRatio": null }
{ "status": "SUCCESS", "articleId": 33, "hitRatio": 0.94 }
{ "status": "FAILED",  "articleId": null, "errorMsg": "LLM 连续3次超时" }
```

**GET /api/generate/tasks?page=1&size=10** → 历史任务列表（含 articleId 便于跳转）

### 2.6 Syllabus 自定义词库接口

**POST /api/syllabus/upload**（multipart，或复用文本粘贴格式）
```json
// data { "syllabusId": 5, "wordCount": 3200 }
// 校验：去重后 ≤5000 词；用户已有自定义词库则覆盖更新（一词库模型）
// 效果：写入 syllabus_word(user_id=?, difficulty='CUSTOM')
```

### 2.7 Article 阅读接口

**GET /api/articles?page=1&size=10** → `{ "total": n, "items":[ {id,title,wordCount,questionCount,source,createdAt} ] }`

**GET /api/articles/{id}**
```json
// data —— 阅读页一次拿全
{ "article": { "id":33, "title":"...", "content":"...[[resilience]]...",
               "wordCount":352, "difficulty":"CET6", "source":"EXPLORE" },
  "words": [ { "wordId": null, "text":"resilience", "hit":1, "collected": false } ],
  "questions": [ { "id":1, "seq":1, "stem":"...", "options":[...],
                   "answer": null,        // ⚠️ 无交卷记录时不返回 answer/explanation/evidence
                   "evidence": null,
                   "relatedWords": ["resilience"],
                   "explanation": null } ],
  "lastAttempt": { "attemptId":7, "score":75.0, "mode":"EXAM", "createdAt":"..." } }  // null=无交卷记录
// answer/explanation 仅在 (mode=PRACTICE) 或 (该用户该文章已有交卷记录) 时返回
```

**GET /api/articles/recent?limit=5** → 近 5 篇阅读记录（首页大卡片用）

**DELETE /api/articles/{id}** → 软删除

### 2.8 Quiz 做题接口

**POST /api/quiz/attempt**（交卷，实战/训练通用）
```json
// 请求
{ "articleId": 33, "mode": "EXAM", "durationSeconds": 480,
  "answers": [ {"questionId":1,"choice":"B"}, {"questionId":2,"choice":"D"} ] }
// data —— 服务端判分后返回
{ "attemptId": 7, "score": 75.0,
  "answers": [ {"questionId":1,"choice":"B","correct":true} ],
  "wrongQuestions": [2,5] }   // 错题 id，复盘页定位用
```

**GET /api/quiz/attempts?articleId=33** → 该文章历史做题记录（复盘回看）

### 2.9 Review 复习反馈接口

**POST /api/review**
```json
// 请求 { "wordId": 1, "quality": 5 }        // quality ∈ {5,3,1} 三档
// data { "nextReviewDate": "2026-09-08", "intervalDays": 3, "status": 1 }
// 若为探索词首次反馈（wordId 来自新收录），自动触发 SM-2 初始化
```

**GET /api/review/stats?days=30** → 近 30 天复习量趋势（看板用，P1）

### 2.10 Dashboard 接口

**GET /api/dashboard**
```json
// data
{ "wordTotal": 42, "wordMastered": 8, "dueToday": 5,
  "articleTotal": 12, "taskTotal": 15, "reviewTotal": 63,
  "quotaUsed": 3, "quotaLimit": 20,
  "recentArticles": [ 近5篇摘要 ] }
```

---

## 3. 阅读页答案保密的实现说明

实战模式的答案防作弊是前后端配合的：

1. 文章详情接口对**无交卷记录的用户**不返回 answer/explanation（上面 2.7 的规则）
2. 前端实战模式进入时只用 stem+options 渲染
3. 交卷接口判分在**服务端**做，前端不参与判分
4. 交卷成功后再次请求文章详情，answer/explanation 解锁返回

> 局限：用户可以 F12 看 Network 提前交卷拿答案——但同"退出重新计时"的决策一致，MVP 阶段防君子不防小人，产品定位是学习工具。

---

## 4. 待确认决策点（本批）

| # | 问题 | 建议 |
|---|------|------|
| C1 | /api/dict 防抖粒度：同用户同词 1s 冷却，是否足够 | 建议 1s，前端再加 200ms 防连点 |
| C2 | 文章正文中目标词标记格式 [[word]]，渲染由前端解析 | 已在原型验证，维持 |
| C3 | 探索模式 CUSTOM 档绑定"用户唯一自定义词库"（覆盖式）还是多词库？ | 建议覆盖式（一词库），界面简单；二期再支持多词库 |

> **2026-09-05 补充（由 DD-二 阅读页设计引发）**：question 表新增 evidence（定位句）、related_words（考察词）字段；新增 POST /api/review/batch 批量复习接口；GET /api/articles/{id} 响应增加 lastAttempt 字段。详见 dd-2-article-page.md 第 6 节。
