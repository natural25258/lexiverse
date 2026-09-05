-- ============================================================
-- 词境 LexiVerse - 数据库详细设计（详细设计阶段产物）
-- MySQL 8.0 / utf8mb4 / InnoDB
-- 依据：SRS v1.2 + HLD v1.1
-- 决策烙印：
--   D-限额：固定窗口，北京时间0点重置，发起时扣减
--   D-实战退出：重新计时，attempt不落库（未交卷不记录）
--   D-历史：阅读记录近5篇
-- ============================================================

CREATE DATABASE IF NOT EXISTS lexiverse DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE lexiverse;

-- ------------------------------------------------------------
-- 1. user 用户表
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `user` (
  `id`              BIGINT       NOT NULL AUTO_INCREMENT,
  `username`        VARCHAR(50)  NOT NULL COMMENT '登录名，唯一',
  `password_hash`   VARCHAR(100) NOT NULL COMMENT 'BCrypt',
  `nickname`        VARCHAR(50)  NULL COMMENT '展示昵称，缺省=username',
  `difficulty`      ENUM('CET4','CET6','KAOYAN','TOEFL') NOT NULL DEFAULT 'CET6' COMMENT '难度档',
  `daily_quota_used` INT         NOT NULL DEFAULT 0 COMMENT '今日已用生成次数',
  `quota_date`      DATE         NULL COMMENT '额度所属日，!= today 则视为0',
  `created_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_username` (`username`)
) ENGINE=InnoDB COMMENT='用户';

-- ------------------------------------------------------------
-- 2. word 生词表
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `word` (
  `id`               BIGINT        NOT NULL AUTO_INCREMENT,
  `user_id`          BIGINT        NOT NULL,
  `text`             VARCHAR(64)   NOT NULL,
  `definition`       VARCHAR(500)  NULL COMMENT '用户自定义或词库自带释义',
  `status`           TINYINT       NOT NULL DEFAULT 0 COMMENT '0新词 1学习中 2待巩固 3已掌握',
  `source`           VARCHAR(20)   NOT NULL DEFAULT 'manual' COMMENT '首次收录来源 manual/import/reading/explore',
  `easiness`         DECIMAL(3,2)  NOT NULL DEFAULT 2.50 COMMENT 'SM-2难度系数',
  `interval_days`    INT           NOT NULL DEFAULT 0,
  `reps`             INT           NOT NULL DEFAULT 0,
  `next_review_date` DATE          NULL COMMENT '下次应复习日',
  `last_reviewed_at` DATETIME      NULL,
  `deleted`          TINYINT       NOT NULL DEFAULT 0 COMMENT '软删除',
  `created_at`       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_user_text` (`user_id`, `text`),
  KEY `idx_user_review` (`user_id`, `next_review_date`),
  KEY `idx_user_status` (`user_id`, `status`)
) ENGINE=InnoDB COMMENT='生词';

-- ------------------------------------------------------------
-- 3. article 文章表
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `article` (
  `id`             BIGINT       NOT NULL AUTO_INCREMENT,
  `user_id`        BIGINT       NOT NULL,
  `title`          VARCHAR(200) NOT NULL,
  `content`        TEXT         NOT NULL COMMENT '正文，目标词以[[word]]标记',
  `word_count`     INT          NOT NULL DEFAULT 0,
  `difficulty`     VARCHAR(10)  NOT NULL DEFAULT 'CET6',
  `question_count` INT          NOT NULL DEFAULT 0,
  `source`         VARCHAR(10)  NOT NULL DEFAULT 'WORDLIST' COMMENT 'WORDLIST选词 / EXPLORE探索',
  `status`         TINYINT      NOT NULL DEFAULT 1 COMMENT '1可用',
  `deleted`        TINYINT      NOT NULL DEFAULT 0,
  `created_at`     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user_created` (`user_id`, `created_at`)
) ENGINE=InnoDB COMMENT='生成文章';

-- ------------------------------------------------------------
-- 4. article_word 文章-生词关联表
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `article_word` (
  `id`               BIGINT       NOT NULL AUTO_INCREMENT,
  `article_id`       BIGINT       NOT NULL,
  `word_id`          BIGINT       NULL COMMENT 'NULL=探索模式的未收录目标词',
  `word_text`        VARCHAR(64)  NOT NULL COMMENT '冗余存词面，探索词收录后可回填word_id',
  `hit`              TINYINT      NOT NULL DEFAULT 0,
  `occurrences`      INT          NOT NULL DEFAULT 0,
  `context_sentence` VARCHAR(500) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_article_wordtext` (`article_id`, `word_text`),
  KEY `idx_word` (`word_id`)
) ENGINE=InnoDB COMMENT='文章生词关联';

-- ------------------------------------------------------------
-- 5. question 题目表
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `question` (
  `id`          BIGINT      NOT NULL AUTO_INCREMENT,
  `article_id`  BIGINT      NOT NULL,
  `seq`         INT         NOT NULL DEFAULT 1 COMMENT '题目顺序',
  `stem`        TEXT        NOT NULL COMMENT '题干',
  `options`     JSON        NOT NULL COMMENT '[{"key":"A","text":"..."},...]',
  `answer`      VARCHAR(5)  NOT NULL COMMENT '答案 key，如 "B"',
  `evidence`    VARCHAR(500) NULL COMMENT '答案定位句（原文逐字摘录）',
  `related_words` VARCHAR(200) NULL COMMENT '考察的目标词，逗号分隔',
  `explanation` TEXT        NULL COMMENT '解析',
  PRIMARY KEY (`id`),
  KEY `idx_article` (`article_id`)
) ENGINE=InnoDB COMMENT='阅读理解题';

-- ------------------------------------------------------------
-- 6. quiz_attempt 做题记录表
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `quiz_attempt` (
  `id`               BIGINT       NOT NULL AUTO_INCREMENT,
  `user_id`          BIGINT       NOT NULL,
  `article_id`       BIGINT       NOT NULL,
  `mode`             VARCHAR(10)  NOT NULL COMMENT 'PRACTICE / EXAM',
  `answers`          JSON         NOT NULL COMMENT '[{"questionId":1,"choice":"B","correct":true},...]',
  `score`            DECIMAL(5,2) NOT NULL DEFAULT 0 COMMENT '正确率%',
  `duration_seconds` INT          NOT NULL DEFAULT 0 COMMENT '作答用时（交卷时计算）',
  `created_at`       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user_article` (`user_id`, `article_id`)
) ENGINE=InnoDB COMMENT='做题记录（交卷才落库，中途退出不记录）';

-- ------------------------------------------------------------
-- 7. gen_task 生成任务表
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `gen_task` (
  `id`                BIGINT       NOT NULL AUTO_INCREMENT,
  `user_id`           BIGINT       NOT NULL,
  `gen_type`          VARCHAR(10)  NOT NULL DEFAULT 'SHORTLIST' COMMENT 'SHORTLIST选词 / EXPLORE探索',
  `word_ids`          VARCHAR(500) NULL COMMENT 'SHORTLIST时的词id JSON数组',
  `explore_config`    VARCHAR(200) NULL COMMENT 'EXPLORE时的配置JSON {difficulty,count,customSyllabusId}',
  `template_id`       BIGINT       NULL,
  `status`            TINYINT      NOT NULL DEFAULT 0 COMMENT '0PENDING 1RUNNING 2SUCCESS 3FAILED',
  `retry_count`       INT          NOT NULL DEFAULT 0,
  `hit_ratio`         DECIMAL(4,3) NULL,
  `error_msg`         VARCHAR(500) NULL,
  `prompt_tokens`     INT          NULL,
  `completion_tokens` INT          NULL,
  `article_id`        BIGINT       NULL,
  `created_at`        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `finished_at`       DATETIME     NULL,
  PRIMARY KEY (`id`),
  KEY `idx_user_status` (`user_id`, `status`),
  KEY `idx_user_created` (`user_id`, `created_at`)
) ENGINE=InnoDB COMMENT='生成任务';

-- ------------------------------------------------------------
-- 8. review_log 复习记录表
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `review_log` (
  `id`            BIGINT   NOT NULL AUTO_INCREMENT,
  `user_id`       BIGINT   NOT NULL,
  `word_id`       BIGINT   NOT NULL,
  `article_id`    BIGINT   NULL COMMENT '反馈来源文章',
  `quality`       TINYINT  NOT NULL COMMENT 'SM-2 quality 5/3/1',
  `prev_interval` INT      NULL,
  `new_interval`  INT      NULL,
  `created_at`    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user_word` (`user_id`, `word_id`),
  KEY `idx_user_created` (`user_id`, `created_at`)
) ENGINE=InnoDB COMMENT='复习记录';

-- ------------------------------------------------------------
-- 9. prompt_template Prompt模板表
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `prompt_template` (
  `id`         BIGINT       NOT NULL AUTO_INCREMENT,
  `name`       VARCHAR(100) NOT NULL,
  `type`       VARCHAR(20)  NOT NULL DEFAULT 'ARTICLE_QUIZ' COMMENT 'ARTICLE_QUIZ/CN_DEF',
  `content`    TEXT         NOT NULL,
  `version`    INT          NOT NULL DEFAULT 1,
  `is_active`  TINYINT      NOT NULL DEFAULT 0,
  `created_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_type_active` (`type`, `is_active`)
) ENGINE=InnoDB COMMENT='Prompt模板';

-- ------------------------------------------------------------
-- 10. syllabus_word 词库表（内置+自定义）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `syllabus_word` (
  `id`         BIGINT       NOT NULL AUTO_INCREMENT,
  `user_id`    BIGINT       NULL COMMENT 'NULL=系统内置；非空=用户自定义词库',
  `word_text`  VARCHAR(64)  NOT NULL,
  `definition` VARCHAR(500) NULL COMMENT '自带中文释义',
  `difficulty` ENUM('CET4','CET6','KAOYAN','TOEFL','CUSTOM') NOT NULL,
  `created_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_diff_word` (`difficulty`, `word_text`),
  KEY `idx_user` (`user_id`)
) ENGINE=InnoDB COMMENT='考试词库（内置四档+用户自定义）';

-- ------------------------------------------------------------
-- 11. dict_cache 释义缓存表
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `dict_cache` (
  `id`           BIGINT       NOT NULL AUTO_INCREMENT,
  `word_text`    VARCHAR(64)  NOT NULL,
  `en_definition` VARCHAR(1000) NULL COMMENT '英文释义（来自free dict）',
  `cn_definition` VARCHAR(1000) NULL COMMENT '中文释义（词库或LLM）',
  `source`       VARCHAR(10)  NOT NULL DEFAULT 'llm' COMMENT 'syllabus/llm',
  `created_at`   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_word` (`word_text`)
) ENGINE=InnoDB COMMENT='释义缓存（三层释义策略的缓存层）';

-- ------------------------------------------------------------
-- 12. sys_config 系统配置表（预留）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `sys_config` (
  `id`          BIGINT       NOT NULL AUTO_INCREMENT,
  `config_key`  VARCHAR(50)  NOT NULL,
  `config_value` VARCHAR(200) NOT NULL,
  `remark`      VARCHAR(200) NULL,
  `updated_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_key` (`config_key`)
) ENGINE=InnoDB COMMENT='系统配置';

-- ------------------------------------------------------------
-- 种子数据
-- ------------------------------------------------------------
INSERT IGNORE INTO `prompt_template` (`name`, `type`, `content`, `version`, `is_active`) VALUES
('article_quiz_v1', 'ARTICLE_QUIZ',
'你是一位英语教育内容创作者。请撰写一篇英语短文并配阅读理解题：\n【文章要求】\n1. 主题自选，自然、连贯、有信息量，像真实杂志文章\n2. 必须包含全部目标词汇，允许常规词形变化（时态/复数），词根可辨认：\n{words}\n3. 难度：{difficulty}，词数约 {length} 词，每个目标词出现1~2次\n【题目要求】\n4. 出 {quizCount} 道四选一单项选择题，其中至少 {targetQuizCount} 道直接考察目标词在文中的语境含义\n5. 每题附一句解析\n【输出格式（严格JSON）】\n{"title":"文章标题","passage":"正文","questions":[{"stem":"题干","options":[{"key":"A","text":"选项"},{"key":"B","text":"选项"},{"key":"C","text":"选项"},{"key":"D","text":"选项"}],"answer":"A","explanation":"解析"}]}\n完成后自查：目标词全部出现、JSON合法、答案与解析一致。',
1, 1),
('cn_def_v1', 'CN_DEF',
'用不超过80字解释英语单词 {word} 的中文释义，格式：词性. 释义。只输出释义本身。', 1, 1);

INSERT IGNORE INTO `sys_config` (`config_key`, `config_value`, `remark`) VALUES
('daily_gen_quota', '20', '每用户每日生成限额'),
('explore_word_count_default', '18', '探索模式默认抽词数'),
('article_length_default', '350', '默认文章词数');
