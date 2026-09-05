# 词境 LexiVerse - 项目计划

## 项目概述

**一句话**：把用户生词本的单词用 LLM 生成阅读文章，在语境中加深记忆的个性化英语学习系统。

**给谁用**：背单词的大学生（CET4/6、考研、雅思）及英语学习者；MVP 阶段以开发者本人为第一用户。

**参考**：WordLearn（生词→阅读题）、context-memory（墨墨生词→文章）、SnapTranslate（划词收词）。仅作需求参考，从零自研。

## 技术栈（已确认）

- 后端：Spring Boot 3 + MyBatis + MySQL 8
- 前端：Vue 3 + Vite + Tailwind CSS（暂定，用户主栈为 Java，前端选学习成本低的）
- LLM：DeepSeek API（deepseek-chat，OpenAI 兼容）
- 部署形态：多用户 Web 服务，开发期单机运行

## 原型：separated（前后端分离）

```
E:\projects\lexiverse\
├── backend/                  # Spring Boot 后端
│   ├── src/main/java/com/lexiverse/
│   │   ├── controller/       # REST API
│   │   ├── service/          # 业务逻辑 + LLM 调用
│   │   ├── mapper/           # MyBatis
│   │   ├── entity/           # 实体
│   │   ├── dto/              # 传输对象
│   │   └── config/           # 配置
│   ├── src/main/resources/
│   │   ├── mapper/           # MyBatis XML
│   │   ├── application.yml
│   │   └── db/schema.sql     # 建库建表
│   └── pom.xml
├── frontend/                 # Vue 3 前端
│   ├── src/
│   │   ├── views/            # 页面
│   │   ├── components/
│   │   ├── api/              # axios 封装
│   │   ├── stores/           # pinia
│   │   └── router/
│   └── package.json
├── docs/                     # 设计文档
│   ├── architecture.md       # 架构设计
│   └── database.md           # 数据库设计
└── README.md
```

## 核心功能（MVP 范围）

1. **用户与生词本**：注册登录（MVP 可简化为单用户无鉴权，表结构预留）、生词 CRUD、手动添加/批量导入（文本粘贴，每行一词）
2. **文章生成流水线**：选择 5~15 个生词 → 调 DeepSeek 生成文章（异步任务）→ 目标词高亮 → 校验目标词命中率（不足自动重试）
3. **阅读与复习闭环**：文章阅读页（点词查义）、复习状态流转（新词→学习中→已掌握）
4. **数据看板**：生词量、已生成文章数、目标词覆盖率、复习曲线

亮点功能按简历规划实现：
- SM-2 简化版间隔复习：当日待复习词自动优先编入新文章
- 生成任务异步化 + 重试 + 目标词命中校验
- Prompt 模板管理（存库，可迭代版本）

## 数据模型（核心表）

| 表 | 说明 |
|----|------|
| user | 用户 |
| word | 生词（含来源、状态、SM-2 字段） |
| article | 生成文章（含原文、高亮 JSON、状态） |
| article_word | 文章-单词关联（含是否命中） |
| gen_task | 生成任务（状态机：PENDING→RUNNING→SUCCESS/FAILED，重试次数） |
| review_log | 复习记录（反馈→SM-2 计算） |
| prompt_template | Prompt 模板版本管理 |

## 页面规划

| 路由 | 页面 | 状态 |
|------|------|------|
| / | 仪表盘（数据看板） | ⬜ |
| /words | 生词本管理 | ⬜ |
| /generate | 生成文章（选词+发起任务+进度） | ⬜ |
| /article/:id | 阅读页（高亮+点词） | ⬜ |
| /review | 复习中心 | ⬜ |

## 阶段划分

- Phase A：架构 + 数据库设计文档，schema.sql ✅
- Phase B：Spring Boot 骨架 + 核心表 CRUD + 文章生成流水线（含 DeepSeek 接入）→ 后端 API 可跑
- Phase C：Vue 前端五大页面 + 对接
- Phase D：SM-2 复习算法 + 数据看板 + 打磨

## 进度记录

- 2026-09-05 Phase A 启动
