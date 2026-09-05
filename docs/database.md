# 词境 LexiVerse - 数据库设计

> 版本：v0.1（2026-09-05）· MySQL 8.0 · utf8mb4

## 设计原则

1. **多用户就绪**：所有业务表挂 user_id，MVP 期固定 user_id=1（开发者本人），未来开放注册零迁移
2. **任务与产物分离**：gen_task 记录生成过程（状态机、重试、成本），article 只存成功产物，职责清晰
3. **复习算法字段内聚**：SM-2 所需的 easiness/interval/reps 直接放 word 表，避免过度设计拆表
4. **软删除**：用户数据（生词、文章）用 deleted 标记，不物理删除

## 表结构

### user（用户）

| 字段 | 类型 | 说明 |
|------|------|------|
| id | BIGINT PK AUTO | |
| username | VARCHAR(50) UNIQUE | |
| password_hash | VARCHAR(100) | MVP 期可空 |
| email | VARCHAR(100) | |
| created_at | DATETIME | |

### word（生词）

| 字段 | 类型 | 说明 |
|------|------|------|
| id | BIGINT PK AUTO | |
| user_id | BIGINT | 所属用户 |
| text | VARCHAR(64) | 单词原文 |
| definition | VARCHAR(500) | 简明释义（生成文章时供 LLM 参考，可空） |
| status | TINYINT | 0新词 1学习中 2待巩固 3已掌握 |
| source | VARCHAR(20) | manual/import/pot 等 |
| easiness | DECIMAL(3,2) | SM-2 难度系数，默认 2.50 |
| interval_days | INT | 当前间隔天数，默认 0 |
| reps | INT | 复习次数，默认 0 |
| next_review_date | DATE | 下次应复习日期 |
| last_reviewed_at | DATETIME | 最近复习时间 |
| deleted | TINYINT | 软删除 |
| created_at / updated_at | DATETIME | |

唯一索引：(user_id, text) 防重复收录。

### article（生成的文章）

| 字段 | 类型 | 说明 |
|------|------|------|
| id | BIGINT PK AUTO | |
| user_id | BIGINT | |
| title | VARCHAR(200) | LLM 生成标题 |
| content | TEXT | 文章正文（目标词以 [[word]] 标记，渲染时高亮） |
| word_count | INT | 词数 |
| difficulty | VARCHAR(10) | CET4/CET6/IELTS/自定义 |
| status | TINYINT | 0草稿 1可用 |
| deleted | TINYINT | |
| created_at | DATETIME | |

### article_word（文章-生词关联）

| 字段 | 类型 | 说明 |
|------|------|------|
| id | BIGINT PK AUTO | |
| article_id | BIGINT | |
| word_id | BIGINT | |
| hit | TINYINT | 是否以目标形态出现在文中 |
| occurrences | INT | 出现次数 |
| context_sentence | VARCHAR(500) | 首次出现的句子（复习时回看语境） |

唯一索引：(article_id, word_id)。

### gen_task（生成任务）

| 字段 | 类型 | 说明 |
|------|------|------|
| id | BIGINT PK AUTO | |
| user_id | BIGINT | |
| word_ids | VARCHAR(500) | 请求的单词 id 集合（JSON） |
| template_id | BIGINT | 使用的 Prompt 模板 |
| status | TINYINT | 0PENDING 1RUNNING 2SUCCESS 3FAILED |
| retry_count | INT | 已重试次数 |
| hit_ratio | DECIMAL(4,3) | 目标词命中率 |
| error_msg | VARCHAR(500) | 失败原因 |
| prompt_tokens / completion_tokens | INT | 成本统计 |
| article_id | BIGINT | 成功后回填产物 |
| created_at / finished_at | DATETIME | |

### review_log（复习记录）

| 字段 | 类型 | 说明 |
|------|------|------|
| id | BIGINT PK AUTO | |
| user_id | BIGINT | |
| word_id | BIGINT | |
| article_id | BIGINT | 在哪篇文章中复习（可空） |
| quality | TINYINT | SM-2 反馈 0~5 |
| prev_interval / new_interval | INT | 算法前后对比（数据闭环用） |
| created_at | DATETIME | |

### prompt_template（Prompt 模板）

| 字段 | 类型 | 说明 |
|------|------|------|
| id | BIGINT PK AUTO | |
| name | VARCHAR(100) | |
| content | TEXT | 模板正文，占位符 {words} {difficulty} {length} |
| version | INT | 同名模板版本递增 |
| is_active | TINYINT | 当前启用 |
| created_at | DATETIME | |

## 关键流程与表的关系

```
生成：gen_task(PENDING) ─异步→ 调LLM → 校验命中率
  ├─ ≥0.8 命中 → article + article_word(hit=1) → task SUCCESS
  └─ <0.8     → retry(≤2) → 仍失败 → task FAILED（保留 error_msg）

复习：文章阅读中点词反馈 quality → review_log + word 表 SM-2 字段更新
      → next_review_date 推后 → 次日生成任务自动带上到期词
```

## SM-2 简化实现（service 层）

```
quality >= 4（记得牢）：interval = (reps==0 ? 1 : reps==1 ? 3 : round(interval*easiness))
quality == 3（模糊）  ：interval = max(1, round(interval*0.6))，reps 不清零
quality <= 2（忘了）  ：interval = 1，reps = 0
easiness = clamp(easiness + (0.1 - (5-q)*(0.08+(5-q)*0.02)), 1.3, 2.8)
```
