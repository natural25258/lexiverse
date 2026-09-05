# 词境 LexiVerse — 概要设计说明书（HLD）

> 版本：v1.0-draft · 日期：2026-09-05 · 依据：SRS v1.2
> v1.1（定稿）：差异项 D1~D3 已决策（自定义词库上传 / 释义双显+缓存 / 复习入口入首页），表 11→12，页面 8→7；确认通过，进入详细设计

---

## 1. 系统架构

### 1.1 架构图（文字版）

```
┌─────────────────────────────────────────────────────────┐
│  浏览器（响应式 Web，手机/桌面）                            │
│  Vue 3 + Vite + Pinia + Vue Router + Element Plus        │
└───────────────┬─────────────────────────────────────────┘
                │ HTTPS / RESTful JSON（JWT Bearer）
┌───────────────▼─────────────────────────────────────────┐
│  后端 Spring Boot 3 单体（分层）                            │
│                                                          │
│  Controller 层   Auth / Word / Article / Generate /      │
│                  Quiz / Dashboard                        │
│  Service 层       AuthService（JWT）                      │
│                  WordService（生词本+导入解析）             │
│                  GenerateService（异步流水线+重试+限额）     │
│                  ExploreService（词库随机抽词）             │
│                  QuizService（做题记录/复盘）               │
│                  Sm2Service（复习调度）                     │
│                  DictService（词典查询+降级）               │
│  Mapper 层（MyBatis）                                     │
└──────┬───────────────┬──────────────────┬───────────────┘
       │ JDBC          │ HTTPS            │ HTTPS
┌──────▼──────┐ ┌──────▼──────────┐ ┌─────▼─────────────┐
│ MySQL 8     │ │ DeepSeek API    │ │ dictionaryapi.dev │
│ lexiverse库 │ │ (OpenAI兼容)    │ │ 免费词典(主源)     │
│ + 内置词库表 │ │ 文章+题目生成    │ │ LLM中文释义(降级)  │
└─────────────┘ └─────────────────┘ └───────────────────┘
```

### 1.2 关键架构决策

| # | 决策 | 理由 |
|---|------|------|
| A1 | 单体分层架构，不做微服务 | 小规模上线，团队1人，单体+清晰分层足够，简历叙述"可演进的模块化单体" |
| A2 | JWT 无状态鉴权 | 多端（手机/电脑浏览器）天然支持，无 Session 粘滞问题 |
| A3 | 生成流水线异步化（线程池+任务表） | LLM 调用 30s~3min，同步阻塞会拖垮 Tomcat；任务状态落库可重试可追溯 |
| A4 | 词典查询双层降级：免费API → LLM 中文释义 | 主源零成本毫秒级；英文释义对基础弱用户不友好时，兜底生成中文释义 |
| A5 | 内置词库作为静态数据导入 MySQL | 探索模式随机抽词需排除"已收录/已掌握"，SQL 一句解决；不做独立词典服务 |
| A6 | 前后端分离，独立部署（前端静态资源 Nginx/CDN） | 开发期 Vite 代理，上线期前端可白嫖静态托管，后端单机即可 |

---

## 2. 数据库设计（全量 v2.0）

> 基于原型 7 表修订，新增 4 表，共 **11 张表**。所有业务表挂 user_id。
> 命名统一 snake_case，全部 InnoDB / utf8mb4。

### 2.1 表清单与职责

| 表 | 职责 | 相对原型变化 |
|----|------|--------------|
| user | 用户与鉴权 | **重设计**：+password_hash、+difficulty(难度档)、+daily_quota_used、+quota_date |
| word | 生词本 | 微调：+collected_from(收录来源：manual/import/reading/explore) |
| article | 生成文章 | 微调：+question_count、+source(EXPLORE/WORDLIST 标记探索模式产物) |
| article_word | 文章-词关联 | 保留 |
| question | 阅读理解题 | **新增**：题干/选项JSON/答案/解析，挂 article |
| quiz_attempt | 实战做题记录 | **新增**：作答JSON/得分/用时/模式 |
| review_log | 复习记录 | 保留 |
| gen_task | 生成任务 | 微调：+gen_type(SHORTLIST/EXPLORE) |
| prompt_template | Prompt 模板 | 保留 |
| syllabus_word | 内置考试词库 | **新增**：word_text/definition/difficulty/idx；含自定义词库（user_id 为空=内置，非空=用户自定义） |
| dict_cache | 释义缓存 | **新增**：LLM 生成的中文释义缓存，热点词零成本毫秒级 |
| sys_config | 系统配置 | **新增**（预留）：限额参数等运行时配置 |

### 2.2 核心表结构（关键字段）

**user**
```sql
id, username UNIQUE, password_hash(BCrypt), difficulty ENUM('CET4','CET6','KAOYAN','TOEFL'),
nickname, daily_quota_used INT, quota_date DATE, created_at
```

**word**（在原型基础上增加）
```sql
+ collected_from VARCHAR(20)  -- manual/import/reading/explore
```

**article**（增加）
```sql
+ question_count INT DEFAULT 0,
+ source VARCHAR(10) DEFAULT 'WORDLIST'  -- WORDLIST / EXPLORE
```

**question**（新）
```sql
id, article_id, type TINYINT(1选择题), stem TEXT,       -- 题干
options JSON,            -- [{"key":"A","text":"..."},...]
answer VARCHAR(5), explanation TEXT,                    -- 答案与解析
seq INT                  -- 题目顺序
```

**quiz_attempt**（新）
```sql
id, user_id, article_id, mode VARCHAR(10),  -- PRACTICE/EXAM
answers JSON,          -- [{"questionId":1,"choice":"B","correct":true},...]
score DECIMAL(5,2), duration_seconds INT, created_at
```

**syllabus_word**（新）
```sql
id, word_text VARCHAR(64), definition VARCHAR(500),
difficulty ENUM('CET4','CET6','KAOYAN','TOEFL','CUSTOM'),
user_id BIGINT NULL,        -- NULL=内置词库；非空=用户自定义词库
UNIQUE KEY uk_diff_word (difficulty, word_text)
```

**dict_cache**（新）
```sql
id, word_text VARCHAR(64) UNIQUE, cn_definition VARCHAR(500),
source VARCHAR(10),        -- syllabus=词库自带 / llm=LLM生成
created_at
```

### 2.3 核心数据流

```
【学习流】收词(manual/import/reading/explore) → word表
   → 选词生成(gen_task) → LLM → 命中校验 → article+question
   → 训练/实战阅读 → 点词反馈(review_log) → SM-2更新word
   → 到期词自动进入下次生成选词
【冷启动】用户无词 → ExploreService 查 syllabus_word(NOT IN word)
   → 随机15~20词 → 同上生成 → 阅读中点词 → 收录进word(collected_from=explore)
【实战流】quiz_attempt(PRACTICE/EXAM) → 复盘页读 attempt+question
   → 复盘中点词收词（同学习流）
```

---

## 3. 模块划分与后端包结构

```
com.lexiverse
├── config/       SecurityConfig, JwtFilter, AsyncConfig, WebConfig, GlobalExceptionHandler
├── controller/   AuthController, WordController, DictController,
│                 GenerateController, ArticleController, QuizController, DashboardController
├── service/      AuthService, WordService, DictService, ExploreService,
│                 GenerateService, Sm2Service, QuizService, DashboardService
├── mapper/       11 张表对应 Mapper
├── entity/       11 个实体
└── dto/          请求/响应对象（RegisterReq, LoginReq, GenStatusResp...）
```

### 3.1 模块职责边界

| 模块 | 职责 | 不负责 |
|------|------|--------|
| Auth | 注册/登录/JWT 签发与校验 | 用户学习数据 |
| Word | 生词 CRUD、导入解析（文本/Excel）、收录去重 | 生成 |
| Dict | 词典查询、双语释义、缓存策略（词库释义优先→LLM 生成→入 dict_cache） | 收词 |
| Generate | 任务状态机、限额校验、LLM 调用、命中校验、重试 | 展示 |
| Explore | 词库抽词（内置四档 + 用户自定义词库）、排除已收录、组装生成请求 | 收词 |
| Quiz | 做题记录、判分、复盘数据组装 | 出题（出题在 Generate） |
| Sm2 | 复习调度计算（纯函数） | 持久化 |
| Dashboard | 统计聚合 | 其他 |

---

## 4. 接口清单（概要级，详细设计出参数）

| 分组 | 接口 | 说明 |
|------|------|------|
| Auth | POST /api/auth/register · /login · GET /me | 注册/登录/当前用户 |
| Word | GET/POST /api/words · POST /api/words/import · POST /api/words/import-file · GET /api/words/due · DELETE /api/words/{id} | 列表/添加/文本导入/文件导入/到期词/删除 |
| Dict | GET /api/dict/{word} | 释义（免费API，降级LLM） |
| Generate | POST /api/generate (body: wordIds 或 {explore:true, difficulty 含 CUSTOM}) · POST /api/syllabus/upload（自定义词库上传） · GET /api/generate/{id}/status | 发起（选词/探索）· 自定义词库 · 轮询 |
| Article | GET /api/articles · GET /api/articles/{id} · DELETE /api/articles/{id} | 列表/详情(含题)/删除 |
| Quiz | POST /api/quiz/attempt · GET /api/quiz/attempts/{id} | 提交作答/复盘查看 |
| Review | POST /api/review | 点词三档反馈 |
| Dashboard | GET /api/dashboard | 统计 |

---

## 5. 前端页面规划

| 路由 | 页面 | 核心组件 |
|------|------|----------|
| /login /register | 登录/注册 | 表单 + 难度档选择（注册时，含“自定义”说明） |
| / | 仪表盘（含复习入口） | 指标卡 + **“今日待复习 N 词”大卡片**（展开到期词列表 + 一键编入新文章按钮，复习是每天起点动作） |
| /words | 生词本 | 列表/筛选/搜索 + 添加弹窗 + 导入（文本/文件） |
| /generate | 生成中心 | 选词器（含"带上今日到期词"）/ 探索模式入口 / 任务进度条 / 历史任务 |
| /article/:id | 阅读页（双模式） | 模式切换、计时器、右侧释义小窗、点词收词、目标词高亮、三档反馈 |
| /article/:id/quiz | 实战答题页 | 倒计时、答题卡、交卷 |
| /article/:id/review | 复盘页 | 答案解析、用时、错题、点词收词 |

### 5.1 阅读页布局（核心页面，双模式）

```
桌面端：
┌─────────────────────────────┬─────────────┐
│  工具栏：模式切换|计时器|进度  │             │
├─────────────────────────────┤  右侧小窗    │
│                             │  （300px）   │
│   文章正文（目标词高亮，       │  点击单词后  │
│   任意词可点）                │  显示释义+   │
│                             │  [加入生词本]│
│                             │  （实战模式  │
│                             │   交卷前隐藏）│
└─────────────────────────────┴─────────────┘
移动端：小窗变为底部抽屉（bottom sheet）
```

---

## 6. 非功能设计

| 项 | 方案 |
|----|------|
| 安全 | BCrypt 密码哈希；JWT 24h 过期；除 auth 外接口全鉴权；导入文件类型/大小白名单（xlsx/csv ≤2MB） |
| 限额 | 每用户 20 次/天（按 quota_date 当日重置）；探索模式同计入 |
| 性能 | 生成异步（线程池 core2/max4/queue50）；词典查询服务端缓存 24h；文章列表分页 |
| 可观测 | logback 滚动日志；gen_task 记录 tokens 便于成本核算 |
| 部署 | 后端 jar 单机 + MySQL；前端 dist 静态托管；环境变量注入 DEEPSEEK_API_KEY |

---

## 7. 差异项决策记录（已全部决策，2026-09-05）

| # | 事项 | 决策 | 方案 |
|---|------|------|------|

| D1 | 探索模式难度档 | 内置四档 + **自定义词库上传** | 用户上传自己的词表（Excel/粘贴，复用 F2.2 组件）作为抽词池；雅思用户导入雅思词表即可；二期找到高质量雅思词库再内置 |
| D2 | 词典释义语言 | **英文+中文双显，三层释义策略** | ①内置词库的词直接用词库自带中文释义（零成本）→②dict_cache 查缓存→③LLM 生成中文释义并写入缓存；英文释义始终走免费 API |
| D3 | 复习中心 | **不做独立页，复习入口入首页** | 仪表盘顶部"今日待复习 N 词"大卡片，展开列表+一键编入新文章；二期做完整复习中心（遗忘曲线/错题本）时再拆独立页 |

---

## 8. 确认记录

1. ✅ 架构：单体分层 + JWT + 异步流水线（A1~A6）
2. ✅ 数据库 12 表（question/quiz_attempt/syllabus_word/dict_cache/sys_config）
3. ✅ 词典三层释义策略（词库释义→缓存→LLM 生成）
4. ✅ 探索模式：内置四档 + 自定义词库上传（雅思二期内置）
5. ✅ 前端 7 页面 + 阅读页双模式布局 + 首页复习大卡片
6. ✅ 差异项 D1~D3 方案（见第 7 节决策记录）

> 2026-09-05 产品负责人（肖文键）确认通过，概要设计定稿，进入详细设计阶段。
