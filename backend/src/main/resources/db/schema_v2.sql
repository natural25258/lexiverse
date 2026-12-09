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
  `explore_config`    VARCHAR(1000) NULL COMMENT 'EXPLORE配置JSON {difficulty,words[],supplemented,supplementFrom}，实测 18 词数组超 200 字符故扩容',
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
-- prompt_template 种子已更新为 article_quiz_v3（四段论证 + 具体论据 + 目标词分布约束）
-- 老库升级只跑 upgrade_prompt_v3.sql 即可，不动表结构
-- ------------------------------------------------------------
INSERT IGNORE INTO `prompt_template` (`name`, `type`, `content`, `version`, `is_active`) VALUES
('article_quiz_v1', 'ARTICLE_QUIZ',
'你是一位英语教育内容创作者。请撰写一篇英语短文并配阅读理解题：\n【文章要求】\n1. 主题自选，自然、连贯、有信息量，像真实杂志文章\n2. 必须包含全部目标词汇，允许常规词形变化（时态/复数），词根可辨认：\n{words}\n3. 难度：{difficulty}，词数约 {length} 词，每个目标词出现1~2次\n【题目要求】\n4. 出 {quizCount} 道四选一单项选择题，其中至少 {targetQuizCount} 道直接考察目标词在文中的语境含义\n5. 每题附一句解析\n【输出格式（严格JSON）】\n{"title":"文章标题","passage":"正文","questions":[{"stem":"题干","options":[{"key":"A","text":"选项"},{"key":"B","text":"选项"},{"key":"C","text":"选项"},{"key":"D","text":"选项"}],"answer":"A","explanation":"解析"}]}\n完成后自查：目标词全部出现、JSON合法、答案与解析一致。',
1, 0),
('article_quiz_v2', 'ARTICLE_QUIZ',
'你是一位资深英语考试命题专家，曾参与{difficulty}考试的阅读理解命题。\n请根据目标词汇创作一篇文章并命题。\n\n【文章要求】\n1. 主题自选（科技/社会/教育/环境/文化等），风格模仿{difficulty}真题阅读文章：\n   - CET4/CET6：说明文或议论文，句式有一定复杂度，含从句嵌套\n   - KAOYAN：论证严谨，句长明显更长，可含抽象概念\n   - TOEFL：学术性说明文，逻辑连接词丰富\n2. 必须包含全部目标词汇，允许时态/复数等常规词形变化（词根可辨认），禁止堆砌：\n   {words}\n3. 难度 {difficulty}，正文约 {length} 词，每个目标词出现 1~2 次\n4. 目标词出现的句子，句式应有一定复杂度（从句/被动/插入语），模拟真题语境\n\n【命题要求（核心：真题式干扰项设计）】\n5. 出 {quizCount} 道四选一单选题，其中至少 {targetQuizCount} 道考察目标词\n6. 正确选项与原文表述必须构成【同义改写关系】：意思相同但用词/句式不同，\n   禁止直接抄原文原句作为正确选项\n7. 干扰项设计规范：\n   - 至少 1 个干扰项使用【原词复现】陷阱：包含原文词眼但语义错误或偷换概念\n   - 至少 1 个干扰项为【过度推断】：超出原文信息范围\n   - 干扰项之间不可互相矛盾到一眼排除\n8. 每题标注 evidence：从正文逐字摘录能支撑答案的句子\n9. 每题标注 relatedWords：该题考察的目标词（数组，可为空）\n\n【输出（严格 JSON，不加任何多余文本）】\n{"title":"文章标题",\n "passage":"正文",\n "questions":[\n   {"stem":"题干",\n    "options":[{"key":"A","text":"..."},{"key":"B","text":"..."},\n                {"key":"C","text":"..."},{"key":"D","text":"..."}],\n    "answer":"B",\n    "evidence":"原文定位句（逐字）",\n    "relatedWords":["resilience"],\n    "explanation":"解析：说明正确项如何同义改写原文、各干扰项错在哪"}]}\n\n【自查后再输出】目标词全部出现；evidence 逐字来自正文；正确项非原文原句；\nJSON 合法且 answer 与 options 匹配。',
2, 0),
('article_quiz_v3', 'ARTICLE_QUIZ',
'你是一位资深英语考试命题专家，曾参与{difficulty}考试的阅读理解命题。\n请从下列候选议题中挑一个与目标词语义最契合的来创作（都不契合可自选更具体的议题）：{topic}\n\n【文章要求】\n1. 选定议题后全文围绕它展开，不得中途换题；不得为了贴题而扭曲论证或硬塞目标词；风格模仿{difficulty}真题阅读文章：\n   - CET4/CET6：说明文或议论文，句式有一定复杂度，含从句嵌套\n   - KAOYAN：论证严谨，句长明显更长，可含抽象概念\n   - TOEFL：学术性说明文，逻辑连接词丰富\n2. 结构（评分重点，必须严格遵守）：\n   - 全文 4 段，各段功能固定：第 1 段由具体现象引出争议并提出中心论点；\n     第 2 段分析成因或运作机制；第 3 段写代价、反方观点或例外情形；第 4 段给出判断或有条件的结论\n   - 每段第一句是主题句，段内其余句子只能用于支撑该主题句（举例、数据、因果、对比）；\n     段末一句回扣中心论点；每段 3~5 句\n   - 禁止罗列式段落：不允许连续两句只陈述事实而无推理关系\n   - 结论段不得复述首段，收尾方式三选一：条件判断（在什么条件下成立）／取舍建议（更该优先什么）／\n     揭示被忽略的张力（真正的问题在别处）；不要每篇都靠 "it depends on…" 同一句式收尾\n3. 具体化（决定像不像真题）：至少 2 处具体信息——具体研究（作者或机构、年份、样本量）、\n   具体国家或机构、具体数字或比例；细节可虚构，但必须自洽且与常识不矛盾；\n   抽象论断之后必须紧跟一个具体例子或数据，不允许整段停在抽象层面\n4. 逻辑衔接：全文至少 4 处不同的显式连接手段（However / In contrast / As a result / Even so /\n   This is because），段间必须有明确推进关系；禁止用无指代的 This / Such 开头成句\n5. 目标词汇（硬性约束：全部出现，优先级高于下面所有结构规则）：\n   {words}\n   - 全部出现，允许时态、单复数等常规词形变化（词根可辨认）；结构、篇幅、段落规则都不得以丢词为代价\n   - 某个词实在难安排时，调整该段论据、或换一个更贴合的候选议题，而不是把它删掉\n   - 每个目标词出现 1 次，最多 2 次，且两次不得在同一段\n   - 分配方法：目标词总数除以 4，按 N/N/N/N 分摊（有余数补到任意一段），单段最多 5 个；\n     动笔前先在提纲里写好“第X段放哪几个词”，写完逐段数一遍，超了就改写该段而不是硬塞\n   - 同一句尽量只放 1 个目标词；两个同句也可接受，但不要连续两句都这样\n   - 不要让连续两段的开头都是目标词所在的句子——刻意感来自重复套路，不来自某个词的位置\n   - 必须承担实际语义（限定、因果、评价、转折）；不得为让它出现而硬造分句、\n     插入与论点无关的内容，或改变段落论点去迁就某个词\n   - 必须用在目标词固有的搭配里（动词与介词、形容词与名词都要合习惯）；\n     宁可整句改写，也不要造 "deteriorate in public trust" 这类别扭搭配\n   - 与本段论证不合的词，安排到别的段落，而不是扭曲论证\n6. 语言：难度 {difficulty}，正文约 {length} 词（4 段，每段 80~100 词，合计 340~380 词）；\n   同一实词不得在相邻两句重复；避免 very / really / a lot of 这类口语表达；\n   句长要有变化，不要连续三句同一句式\n\n【命题要求（核心：真题式干扰项设计）】\n7. 出 {quizCount} 道四选一单选题，其中至少 {targetQuizCount} 道考察目标词\n8. 正确选项与原文表述必须构成【同义改写关系】：意思相同但用词或句式不同，\n   禁止直接抄原文原句作为正确选项\n9. 干扰项设计规范：\n   - 至少 1 个干扰项使用【原词复现】陷阱：包含原文词眼但语义错误或偷换概念\n   - 至少 1 个干扰项为【过度推断】：超出原文信息范围\n   - 干扰项之间不可互相矛盾到一眼排除\n10. 每题标注 evidence：从正文逐字摘录能支撑答案的句子\n11. 每题标注 relatedWords：该题考察的目标词（数组，可为空）\n12. 题干须覆盖不同层次：主旨、细节、推断、词义，不要全部问细节\n\n【输出（严格 JSON，不加任何多余文本）】\n先写提纲再写正文，字段顺序必须是 outline → title → passage → questions：\n{"outline":["第1段：现象与论点","第2段：成因","第3段：代价或反方","第4段：结论"],\n "title":"文章标题",\n "passage":"正文（4 段，段间用空行分隔）",\n "questions":[\n   {"stem":"题干",\n    "options":[{"key":"A","text":"..."},{"key":"B","text":"..."},\n               {"key":"C","text":"..."},{"key":"D","text":"..."}],\n    "answer":"B",\n    "evidence":"原文定位句（逐字）",\n    "relatedWords":["resilience"],\n    "explanation":"解析：说明正确项如何同义改写原文、各干扰项错在哪"}]}\n\n【自查后再输出】目标词全部出现（一个都不能少）、每段不超过 5 个且不重复；每段有主题句且段内句子都在支撑它；\n具体信息不少于 2 处；evidence 逐字来自正文；正确项非原文原句；JSON 合法且 answer 与 options 匹配。',
3, 1),
('cn_def_v1', 'CN_DEF',
'用不超过80字解释英语单词 {word} 的中文释义，格式：词性. 释义。只输出释义本身。', 1, 1);

INSERT IGNORE INTO `sys_config` (`config_key`, `config_value`, `remark`) VALUES
('daily_gen_quota', '20', '每用户每日生成限额'),
('explore_word_count_default', '18', '探索模式默认抽词数'),
('article_length_default', '350', '默认文章词数');
