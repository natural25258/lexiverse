# 词境 LexiVerse

[![CI](https://github.com/natural25258/lexiverse/actions/workflows/ci.yml/badge.svg)](https://github.com/natural25258/lexiverse/actions/workflows/ci.yml)
![Java](https://img.shields.io/badge/Java-17-ED8B00?logo=openjdk&logoColor=white)
![Spring Boot](https://img.shields.io/badge/Spring%20Boot-3.2-6DB33F?logo=springboot&logoColor=white)
![Vue](https://img.shields.io/badge/Vue-3-4FC08D?logo=vuedotjs&logoColor=white)
![Tests](https://img.shields.io/badge/tests-79%20passing-brightgreen)
![License](https://img.shields.io/badge/license-MIT-blue)

**在线演示**：http://47.111.175.255 （阿里云轻量服务器，可直接注册试用）

> **把你自己的生词，变成一篇为你量身写的英语文章。**
> 背单词最痛苦的不是记不住，是记了没用——因为脱离语境。LexiVerse 用 LLM 把生词编进文章，让你在真实语境里读、在阅读里记，再用 SM-2 间隔复习把记忆钉住。

<sub>**English TL;DR** — LexiVerse turns your personal vocabulary list into AI-generated reading passages. You read the words in context, rate how well you knew each one, and an SM-2 scheduler decides when they come back. Spring Boot + Vue 3 + DeepSeek.</sub>

---

## 为什么做这个

| 现有工具的痛点 | LexiVerse 的做法 |
|---|---|
| 刷卡片脱离语境，背了就忘 | 生词自动编进文章，语境 + 间隔重复双引擎 |
| 查词和背词是两个 App，导来导去 | 站内查词即收，收学一体 |
| 例句来自固定教材，与你无关 | 按**你的**生词和难度档实时生成 |
| 手机查的词、电脑读的文章不互通 | 响应式网页，账号数据云端同步 |

完整需求分析见 [docs/srs.md](docs/srs.md)。

---

## 核心闭环

```mermaid
flowchart TD
    A[生词本] --> B[选词发起生成]
    B --> C[异步生成任务]
    C --> D{硬校验}
    D -->|不合规| C
    D -->|通过| E[阅读：训练 / 实战]
    E --> F[三档反馈]
    F --> G[SM-2 调度]
    G -->|到期词优先| A
```

**设计上的三个关键决定：**

1. **不信 LLM 自觉** — 模型返回的 JSON 要过硬校验：题目数量、选项唯一性、`answer` 必须在选项里、`evidence` 必须逐字出现在正文中。任何一条不过就重试。
2. **答案默认保密** — 实战模式下 `answer/evidence/explanation` 一律不下发，即使已有交卷记录。脱敏逻辑有 11 个测试用例锁着。
3. **标记由后端注入** — LLM 只输出纯文章，`[[word]]` 高亮由后端按词干匹配注入，避免模型把标记写错位置。

---

## 功能

- **生词本**：手动添加 / 文本粘贴 / Excel 上传，按状态筛选，软删除可恢复
- **生成流水线**：异步任务 + 进度反馈 + 失败重试 + 每日额度控制
- **探索模式**：没有生词也能用——按难度档从 12k 内置考试词库随机抽词生成
- **双模式阅读**：训练模式可点词查义、随手收录；实战模式计时、无查词、交卷后复盘
- **同步出题**：生成文章时一并产出 3~5 道真题风格单选题，含同义改写型正确项与三类干扰项
- **SM-2 复习**：三档反馈驱动 easiness / interval / reps，到期词优先编入新文章
- **数据看板**：生词总量、已掌握、文章数、今日到期

---

## 技术栈

| 层 | 选型 |
|---|---|
| 后端 | Spring Boot 3.2 · MyBatis（全注解，无 XML）· MySQL 8 · Java 17 |
| LLM | DeepSeek（OpenAI 兼容协议），JDK 原生 `HttpClient`，无重框架依赖 |
| 前端 | Vue 3 · Vite · TypeScript · Pinia · Element Plus |
| 测试 | JUnit 5 · AssertJ · Mockito（60 个用例） |
| CI | GitHub Actions（后端测试 + 前端类型检查与构建） |

---

## 快速开始

### 前置

- JDK 17+
- Maven 3.8+（或用仓库自带的 `mvnw`）
- MySQL 8.0
- Node 20+（前端）
- DeepSeek API Key（[获取地址](https://platform.deepseek.com)）

### 1. 配置

```bash
cp .env.example .env
# 编辑 .env，至少填 DEEPSEEK_API_KEY、DB_PASSWORD、LEXIVERSE_JWT_SECRET
```

### 2. 建库

```bash
# 用 schema_v2.sql（完整结构），不要用 schema.sql（旧版，缺字段）
mysql -u root -p < backend/src/main/resources/db/schema_v2.sql
# 中文对照字段
mysql -u root -p lexiverse < backend/src/main/resources/db/upgrade_v3_translation.sql
# 内置词库（探索模式要用，CET4/CET6/考研/托福 共 1.2 万词）
mysql -u root -p lexiverse < backend/scripts/syllabus_seed.sql
```

> `schema_v2.sql` 自带 `CREATE DATABASE` 和 `USE lexiverse`，直接执行即可，其种子数据已包含
> `article_quiz_v3` 提示词。
>
> **老库升级**（已有数据、不想重建）只跑增量脚本，都只改数据不改结构：
> `upgrade_v3_translation.sql`（补中文对照字段）、`upgrade_prompt_v3.sql`（提示词升到 v3，幂等）。
>
> 建库脚本都用了 `CREATE TABLE IF NOT EXISTS`，**先执行旧版会把表占住，导致后续补列失效**——这是实际踩过的坑。

### 3. 启动

**Windows 一键启动：**

```powershell
.\run.ps1
```

脚本会读取 `.env`、检查 MySQL、拉起前后端并打开浏览器。

**手动启动：**

```bash
# 后端（:9000）
cd backend
mvn spring-boot:run

# 前端（:5173）
cd frontend
npm install
npm run dev
```

访问 http://localhost:5173

### 4. 生产配置

```bash
SPRING_PROFILES_ACTIVE=prod java -jar backend/target/lexiverse-backend-0.1.0.jar
```

`prod` profile **不提供任何默认密钥**：缺少 `DB_HOST`、`DB_USER`、`DB_PASSWORD`、`LEXIVERSE_JWT_SECRET`、`DEEPSEEK_API_KEY` 中任意一项，应用会直接启动失败，而不是带着弱默认值上线。

---

## 测试

```bash
cd backend
mvn test        # 79 个用例，约 3 秒
```

| 测试类 | 用例 | 覆盖 |
|---|---|---|
| `StemmerTest` | 14 | 词干还原、词形命中、误命中防护 |
| `Sm2ServiceTest` | 12 | 复习调度、easiness 边界、掌握判定 |
| `ArticleServiceTest` | 13 | **答案脱敏**、脏数据容错 |
| `GeneratePipelineTest` | 34 | 命中率、evidence 逐字校验、标记注入、目标词分布 |
| `AnswerRebalanceTest` | 6 | 正确选项位置均衡、解析字母重映射 |

CI 在每次 push 自动运行，并额外做前端 `vue-tsc` 类型检查与生产构建。

---

## 项目结构

```
lexiverse/
├── backend/                    Spring Boot 后端
│   └── src/main/java/com/lexiverse/
│       ├── controller/         REST API
│       ├── service/            Sm2 / 生成流水线 / 文章 / 复习 / 词典
│       ├── mapper/             MyBatis 注解 Mapper
│       ├── entity/             实体
│       └── config/             异步线程池 / JWT 过滤器 / 全局异常
├── frontend/                   Vue 3 前端
│   └── src/{views,components,stores,api}
├── docs/                       设计文档
│   ├── srs.md                  需求规格
│   ├── hld.md                  概要设计
│   ├── dd-1~4.md               详细设计
│   └── mockups/                界面设计稿
└── .github/workflows/ci.yml    CI
```

---

## 设计文档

这个项目的文档先行：需求 → 概要设计 → 详细设计 → 编码 → 测试。

- [需求规格说明书](docs/srs.md) — 痛点、场景、功能清单、验收标准、决策记录
- [概要设计](docs/hld.md) — 架构、模块划分、关键取舍
- [详细设计](docs/dd-1-database-api.md) — 数据库与 API、文章页、算法与 Prompt、页面

---

## 已知限制

- 单篇文章生成需 1~3 分钟（LLM 串行生成 + 重试），尚未做流式输出
- 词干还原是简化实现，`deteriorate/deterioration`、`resilience/resilient` 这类不做还原（已用测试登记为已知行为）
- 每日额度控制依赖数据库行锁，尚未做分布式限流
- 未提供 Docker 部署方案（计划中）

## Roadmap

- [ ] 生成流式输出，把感知延迟降到 3 秒内
- [ ] Docker Compose 一键部署
- [ ] 语料库检索模式：优先从真实文章里找包含目标词的段落，命中不到再生成
- [ ] 复习热力图与遗忘曲线对比
- [ ] AI 互动练习（造句批改、对话式巩固）

---

## License

[MIT](LICENSE)
