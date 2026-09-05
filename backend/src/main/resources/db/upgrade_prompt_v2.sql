-- ============================================================
-- 词境 LexiVerse - Prompt 模板升级：article_quiz_v1 → v2
-- 依据：DD-三 5.1（真题式干扰项设计：同义改写/原词复现/过度推断）
-- 幂等：可重复执行
-- ============================================================
USE lexiverse;

-- v1 停用
UPDATE `prompt_template` SET `is_active` = 0
WHERE `type` = 'ARTICLE_QUIZ' AND `name` = 'article_quiz_v1';

-- v2 插入并激活（存在则跳过，再单独激活）
INSERT IGNORE INTO `prompt_template` (`name`, `type`, `content`, `version`, `is_active`) VALUES
('article_quiz_v2', 'ARTICLE_QUIZ',
'你是一位资深英语考试命题专家，曾参与{difficulty}考试的阅读理解命题。\n请根据目标词汇创作一篇文章并命题。\n\n【文章要求】\n1. 主题自选（科技/社会/教育/环境/文化等），风格模仿{difficulty}真题阅读文章：\n   - CET4/CET6：说明文或议论文，句式有一定复杂度，含从句嵌套\n   - KAOYAN：论证严谨，句长明显更长，可含抽象概念\n   - TOEFL：学术性说明文，逻辑连接词丰富\n2. 必须包含全部目标词汇，允许时态/复数等常规词形变化（词根可辨认），禁止堆砌：\n   {words}\n3. 难度 {difficulty}，正文约 {length} 词，每个目标词出现 1~2 次\n4. 目标词出现的句子，句式应有一定复杂度（从句/被动/插入语），模拟真题语境\n\n【命题要求（核心：真题式干扰项设计）】\n5. 出 {quizCount} 道四选一单选题，其中至少 {targetQuizCount} 道考察目标词\n6. 正确选项与原文表述必须构成【同义改写关系】：意思相同但用词/句式不同，\n   禁止直接抄原文原句作为正确选项\n7. 干扰项设计规范：\n   - 至少 1 个干扰项使用【原词复现】陷阱：包含原文词眼但语义错误或偷换概念\n   - 至少 1 个干扰项为【过度推断】：超出原文信息范围\n   - 干扰项之间不可互相矛盾到一眼排除\n8. 每题标注 evidence：从正文逐字摘录能支撑答案的句子\n9. 每题标注 relatedWords：该题考察的目标词（数组，可为空）\n\n【输出（严格 JSON，不加任何多余文本）】\n{\"title\":\"文章标题\",\n \"passage\":\"正文\",\n \"questions\":[\n   {\"stem\":\"题干\",\n    \"options\":[{\"key\":\"A\",\"text\":\"...\"},{\"key\":\"B\",\"text\":\"...\"},\n                {\"key\":\"C\",\"text\":\"...\"},{\"key\":\"D\",\"text\":\"...\"}],\n    \"answer\":\"B\",\n    \"evidence\":\"原文定位句（逐字）\",\n    \"relatedWords\":[\"resilience\"],\n    \"explanation\":\"解析：说明正确项如何同义改写原文、各干扰项错在哪\"}]}\n\n【自查后再输出】目标词全部出现；evidence 逐字来自正文；正确项非原文原句；\nJSON 合法且 answer 与 options 匹配。',
2, 1);

UPDATE `prompt_template` SET `is_active` = 1
WHERE `type` = 'ARTICLE_QUIZ' AND `name` = 'article_quiz_v2';
