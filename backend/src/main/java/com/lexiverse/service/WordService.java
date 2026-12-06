package com.lexiverse.service;

import com.lexiverse.common.BizException;
import com.lexiverse.common.ErrorCode;
import com.lexiverse.entity.Word;
import com.lexiverse.mapper.ArticleWordMapper;
import com.lexiverse.mapper.WordMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
public class WordService {

    private final WordMapper wordMapper;
    private final ArticleWordMapper articleWordMapper;

    private static final Pattern WORD_PATTERN = Pattern.compile("^[a-zA-Z][a-zA-Z'-]*$");
    /** 结构化错误明细上限（契约 R-4） */
    private static final int MAX_ERRORS = 50;

    /** 添加单词：大小写不敏感幂等 + 软删复活（W6） */
    public Map<String, Object> addWord(Long userId, String rawText, String definition) {
        String text = normalize(rawText);
        String def = sanitizeDefinition(definition);

        Word existing = wordMapper.selectIncludeDeleted(userId, text);
        if (existing != null) {
            if (existing.getDeleted() == 0) {
                return Map.of("id", existing.getId(), "text", existing.getText(), "duplicated", true);
            }
            // 软删词复活：恢复并覆盖释义
            wordMapper.revive(existing.getId(), userId, def != null ? def : existing.getDefinition());
            return Map.of("id", existing.getId(), "text", existing.getText(), "duplicated", false, "revived", true);
        }

        Word word = new Word();
        word.setUserId(userId);
        word.setText(text);
        word.setDefinition(def);
        word.setSource("manual");
        // 新词当天即到期：否则 next_review_date 为 NULL，到期查询（要求非 NULL）
        // 会把它永久排除在复习队列之外
        word.setNextReviewDate(LocalDate.now());
        wordMapper.insert(word);
        return Map.of("id", word.getId(), "text", word.getText(), "duplicated", false);
    }

    /** 批量导入（文本粘贴，每行一词或 word|释义）；结构化反馈（R-4/W1：行号跳过空行） */
    public Map<String, Object> importText(Long userId, String raw) {
        int added = 0, duplicated = 0;
        List<Map<String, Object>> errors = new ArrayList<>();
        String[] lines = raw == null ? new String[0] : raw.split("\n");
        int dataRow = 0;
        for (String line : lines) {
            String s = line.trim();
            if (s.isEmpty()) continue;
            dataRow++;
            String[] parts = s.split("\\|", 2);
            String text = parts[0].trim();
            String def = parts.length > 1 ? sanitizeDefinition(parts[1].trim()) : null;

            if (!WORD_PATTERN.matcher(text).matches()) {
                if (errors.size() < MAX_ERRORS) {
                    errors.add(Map.of("line", dataRow, "text", truncate(s, 40), "reason", "单词含非法字符"));
                }
                continue;
            }
            String normalized = text.toLowerCase();
            Word existing = wordMapper.selectIncludeDeleted(userId, normalized);
            if (existing != null) {
                if (existing.getDeleted() == 0) {
                    duplicated++;
                } else {
                    wordMapper.revive(existing.getId(), userId, def != null ? def : existing.getDefinition());
                    added++;
                }
                continue;
            }
            Word word = new Word();
            word.setUserId(userId);
            word.setText(normalized);
            word.setDefinition(def);
            word.setSource("import");
            word.setNextReviewDate(LocalDate.now());
            wordMapper.insert(word);
            added++;
        }
        return Map.of("added", added, "duplicated", duplicated,
                "invalid", countInvalid(lines), "errors", errors);
    }

    /** 阅读页/复盘页收词（source=reading）——与手动添加共用幂等逻辑 */
    public Map<String, Object> collectFromReading(Long userId, String rawText, String definition,
                                                   Long articleId) {
        String text = normalize(rawText);
        String def = sanitizeDefinition(definition);
        Long wordId;
        boolean duplicated;
        Word existing = wordMapper.selectIncludeDeleted(userId, text);
        if (existing != null && existing.getDeleted() == 0) {
            wordId = existing.getId();
            duplicated = true;
        } else if (existing != null) {
            wordMapper.revive(existing.getId(), userId, def != null ? def : existing.getDefinition());
            wordId = existing.getId();
            duplicated = false;
        } else {
            Word word = new Word();
            word.setUserId(userId);
            word.setText(text);
            word.setDefinition(def);
            word.setSource("reading");
            word.setNextReviewDate(LocalDate.now());
            wordMapper.insert(word);
            wordId = word.getId();
            duplicated = false;
        }
        // DD-二 2.2：若该词是本文目标词，article_word.word_id 回填（探索词收录后进入学习流）
        if (articleId != null) {
            articleWordMapper.backfillWordId(articleId, text, wordId);
        }
        return Map.of("id", wordId, "duplicated", duplicated);
    }

    public Map<String, Object> listWords(Long userId, Integer status, String keyword,
                                         int page, int size) {
        int safeSize = Math.min(Math.max(size, 1), 100);
        int offset = (Math.max(page, 1) - 1) * safeSize;
        List<Word> items = wordMapper.selectPage(userId, status,
                keyword == null || keyword.isBlank() ? null : keyword.toLowerCase(), offset, safeSize);
        int total = wordMapper.countPage(userId, status,
                keyword == null || keyword.isBlank() ? null : keyword.toLowerCase());
        return Map.of("total", total, "items", items);
    }

    public List<Word> dueWords(Long userId, int limit) {
        return wordMapper.selectDueForReview(userId, java.time.LocalDate.now(),
                Math.min(Math.max(limit, 1), 50));
    }

    public void deleteWord(Long userId, Long id) {
        if (wordMapper.softDelete(id, userId) == 0) {
            throw new BizException(ErrorCode.NOT_FOUND, "生词不存在");
        }
    }

    public Word requireWord(Long userId, Long wordId) {
        Word word = wordMapper.selectById(wordId, userId);
        if (word == null) {
            throw new BizException(ErrorCode.NOT_FOUND, "生词不存在");
        }
        return word;
    }

    // ---------- 内部工具 ----------

    private String normalize(String raw) {
        if (raw == null) throw new BizException(ErrorCode.BAD_PARAM, "单词不能为空");
        String t = raw.trim().toLowerCase();
        if (!WORD_PATTERN.matcher(t).matches()) {
            throw new BizException(ErrorCode.BAD_PARAM, "单词格式不合法（仅英文字母与连字符）");
        }
        return t;
    }

    private String sanitizeDefinition(String def) {
        if (def == null) return null;
        String t = def.trim();
        if (t.isEmpty()) return null;
        return t.length() > 500 ? t.substring(0, 500) : t;
    }

    private int countInvalid(String[] lines) {
        int count = 0;
        for (String line : lines) {
            String s = line.trim();
            if (s.isEmpty()) continue;
            String text = s.split("\\|", 2)[0].trim();
            if (!WORD_PATTERN.matcher(text).matches()) count++;
        }
        return count;
    }

    private String truncate(String s, int max) {
        return s.length() > max ? s.substring(0, max) + "…" : s;
    }
}
