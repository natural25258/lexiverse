-- ============================================================
-- 词境 LexiVerse - 建库建表脚本
-- MySQL 8.0 / utf8mb4 / InnoDB
-- ============================================================

CREATE DATABASE IF NOT EXISTS lexiverse DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE lexiverse;

-- ------------------------------------------------------------
-- 用户表
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `user` (
  `id`            BIGINT       NOT NULL AUTO_INCREMENT,
  `username`      VARCHAR(50)  NOT NULL,
  `password_hash` VARCHAR(100) NULL,
  `email`         VARCHAR(100) NULL,
  `created_at`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_username` (`username`)
) ENGINE=InnoDB COMMENT='用户';

-- ------------------------------------------------------------
-- 生词表（含 SM-2 调度字段）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `word` (
  `id`                BIGINT        NOT NULL AUTO_INCREMENT,
  `user_id`           BIGINT        NOT NULL,
  `text`              VARCHAR(64)   NOT NULL,
  `definition`        VARCHAR(500)  NULL COMMENT '简明释义，供LLM参考',
  `status`            TINYINT       NOT NULL DEFAULT 0 COMMENT '0新词 1学习中 2待巩固 3已掌握',
  `source`            VARCHAR(20)   NOT NULL DEFAULT 'manual',
  `easiness`          DECIMAL(3,2)  NOT NULL DEFAULT 2.50 COMMENT 'SM-2难度系数',
  `interval_days`     INT           NOT NULL DEFAULT 0,
  `reps`              INT           NOT NULL DEFAULT 0,
  `next_review_date`  DATE          NULL COMMENT '下次应复习日期',
  `last_reviewed_at`  DATETIME      NULL,
  `deleted`           TINYINT       NOT NULL DEFAULT 0,
  `created_at`        DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`        DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_user_text` (`user_id`, `text`),
  KEY `idx_user_review` (`user_id`, `next_review_date`)
) ENGINE=InnoDB COMMENT='生词';

-- ------------------------------------------------------------
-- 文章表
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `article` (
  `id`          BIGINT       NOT NULL AUTO_INCREMENT,
  `user_id`     BIGINT       NOT NULL,
  `title`       VARCHAR(200) NOT NULL,
  `content`     TEXT         NOT NULL COMMENT '正文，目标词以[[word]]标记',
  `translation` TEXT         NULL COMMENT '中文对照，JSON 数组按段落对齐',
  `word_count`  INT          NOT NULL DEFAULT 0,
  `difficulty`  VARCHAR(10)  NOT NULL DEFAULT 'CET6',
  `status`      TINYINT      NOT NULL DEFAULT 1 COMMENT '0草稿 1可用',
  `deleted`     TINYINT      NOT NULL DEFAULT 0,
  `created_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user_created` (`user_id`, `created_at`)
) ENGINE=InnoDB COMMENT='生成文章';

-- ------------------------------------------------------------
-- 文章-生词关联表
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `article_word` (
  `id`                BIGINT       NOT NULL AUTO_INCREMENT,
  `article_id`        BIGINT       NOT NULL,
  `word_id`           BIGINT       NOT NULL,
  `hit`               TINYINT      NOT NULL DEFAULT 0 COMMENT '是否命中目标形态',
  `occurrences`       INT          NOT NULL DEFAULT 0,
  `context_sentence`  VARCHAR(500) NULL COMMENT '首次出现的句子',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_article_word` (`article_id`, `word_id`),
  KEY `idx_word` (`word_id`)
) ENGINE=InnoDB COMMENT='文章生词关联';

-- ------------------------------------------------------------
-- 生成任务表（状态机）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `gen_task` (
  `id`                 BIGINT       NOT NULL AUTO_INCREMENT,
  `user_id`            BIGINT       NOT NULL,
  `word_ids`           VARCHAR(500) NOT NULL COMMENT 'JSON数组',
  `template_id`        BIGINT       NULL,
  `status`             TINYINT      NOT NULL DEFAULT 0 COMMENT '0PENDING 1RUNNING 2SUCCESS 3FAILED',
  `retry_count`        INT          NOT NULL DEFAULT 0,
  `hit_ratio`          DECIMAL(4,3) NULL,
  `error_msg`          VARCHAR(500) NULL,
  `prompt_tokens`      INT          NULL,
  `completion_tokens`  INT          NULL,
  `article_id`         BIGINT       NULL COMMENT '成功后回填',
  `created_at`         DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `finished_at`        DATETIME     NULL,
  PRIMARY KEY (`id`),
  KEY `idx_user_status` (`user_id`, `status`)
) ENGINE=InnoDB COMMENT='生成任务';

-- ------------------------------------------------------------
-- 复习记录表
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `review_log` (
  `id`            BIGINT  NOT NULL AUTO_INCREMENT,
  `user_id`       BIGINT  NOT NULL,
  `word_id`       BIGINT  NOT NULL,
  `article_id`    BIGINT  NULL,
  `quality`       TINYINT NOT NULL COMMENT 'SM-2反馈0~5',
  `prev_interval` INT     NULL,
  `new_interval`  INT     NULL,
  `created_at`    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user_word` (`user_id`, `word_id`)
) ENGINE=InnoDB COMMENT='复习记录';

-- ------------------------------------------------------------
-- Prompt 模板表
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `prompt_template` (
  `id`         BIGINT       NOT NULL AUTO_INCREMENT,
  `name`       VARCHAR(100) NOT NULL,
  `content`    TEXT         NOT NULL COMMENT '含{words}{difficulty}{length}占位符',
  `version`    INT          NOT NULL DEFAULT 1,
  `is_active`  TINYINT      NOT NULL DEFAULT 0,
  `created_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_name_version` (`name`, `version`)
) ENGINE=InnoDB COMMENT='Prompt模板';

-- ------------------------------------------------------------
-- 种子数据：默认用户 + 默认 Prompt 模板
-- ------------------------------------------------------------
INSERT IGNORE INTO `user` (`id`, `username`) VALUES (1, 'dev');

INSERT INTO `prompt_template` (`name`, `content`, `version`, `is_active`)
VALUES (
  'article_v1',
  '你是一位英语教育内容创作者。请根据要求撰写一篇英语短文：\n1. 主题自选，但必须自然、连贯、有信息量，像一篇真实杂志文章\n2. 必须包含以下全部目标词汇，且每个词以原形出现（允许常规词形变化如时态、复数，但词根必须可辨认）：{words}\n3. 难度水平：{difficulty}\n4. 词数约 {length} 词\n5. 每个目标词尽量出现 1~2 次，不要堆砌\n6. 输出格式：第一行文章标题（不加任何前缀），随后空一行，正文分段落输出\n\n完成后自查：逐一确认每个目标词都已出现，若有遗漏请修改后再输出。',
  1,
  1
);
