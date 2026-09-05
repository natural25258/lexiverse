# 词境 LexiVerse

基于 LLM 的个性化英语学习内容生成系统：把生词本的单词自动生成阅读文章，在语境中加深记忆，配合 SM-2 间隔复习算法形成学习闭环。

## 快速开始

### 环境要求

- JDK 17+
- Maven 3.8+
- MySQL 8.0（本机已装，root 密码 123456）
- DeepSeek API Key（环境变量 DEEPSEEK_API_KEY）

### 安装与运行

```bash
# 1. 建库（首次）
mysql -u root -p < backend/src/main/resources/db/schema.sql

# 2. 启动后端（端口 9000）
cd backend
export DEEPSEEK_API_KEY=sk-xxxx    # Windows PowerShell: $env:DEEPSEEK_API_KEY="sk-xxxx"
mvn spring-boot:run

# 3. 前端（见 frontend/，Phase C 提供）
```

## 目录结构

```
backend/
├── src/main/java/com/lexiverse/
│   ├── controller/     # REST API（words / generate / articles / dashboard）
│   ├── service/        # Sm2Service（复习算法）、LlmService（DeepSeek 封装）、GenerateService（生成流水线）
│   ├── mapper/         # MyBatis 注解 Mapper
│   ├── entity/         # Word / Article / GenTask
│   └── config/         # 异步线程池、CORS、全局异常
├── src/main/resources/
│   ├── db/schema.sql   # 建库建表 + 种子 Prompt 模板
│   └── application.yml
docs/
├── database.md         # 数据库设计文档
└── architecture.md     # 架构设计文档（Phase B 补充）
```

## 核心流程

```
生词导入(手动/批量) → 选词发起生成任务(异步)
  → DeepSeek 写文章 → 目标词命中校验(词干匹配, <0.8 自动重试)
  → article + article_word 落库 → 阅读页点词反馈 quality(0~5)
  → SM-2 更新 easiness/interval/reps → 次日到期词优先编入新文章
```

## 技术栈

Spring Boot 3.2 / MyBatis 3.0 / MySQL 8 / Java 17 原生 HttpClient 调用 OpenAI 兼容 API（DeepSeek）
