-- ============================================================
-- v3：中文对照
-- 2026-11-30
--
-- article.translation 存 JSON 数组，按段落与 content 一一对应，
-- 例：["第一段译文","第二段译文"]
-- 生成时校验段落数一致才写入；不一致则为 NULL（前端开关自动禁用）。
-- ============================================================

ALTER TABLE `article`
  ADD COLUMN `translation` TEXT NULL COMMENT '中文对照，JSON 数组按段落对齐' AFTER `content`;
