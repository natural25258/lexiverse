package com.lexiverse.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.lexiverse.common.BizException;
import com.lexiverse.common.ErrorCode;
import com.lexiverse.entity.Article;
import com.lexiverse.entity.ArticleWord;
import com.lexiverse.entity.QuizAttempt;
import com.lexiverse.entity.Word;
import com.lexiverse.mapper.ArticleMapper;
import com.lexiverse.mapper.ArticleWordMapper;
import com.lexiverse.mapper.QuestionMapper;
import com.lexiverse.mapper.QuizAttemptMapper;
import com.lexiverse.mapper.WordMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.*;

/**
 * 阅读页数据（DD-一 2.7 + DD-二）。
 *
 * 答案保密规则（DD-一 3，2026-09-13 修订）：
 *   questions 的 answer/explanation/evidence 仅当 mode=PRACTICE 时返回；
 *   mode=EXAM 一律脱敏（即使已有交卷记录，保证重考不泄露）。
 *   复盘恢复路径前端同样以 PRACTICE 拉取；lastAttempt 仅用于判定直接进复盘。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ArticleService {

    private final ArticleMapper articleMapper;
    private final ArticleWordMapper articleWordMapper;
    private final QuestionMapper questionMapper;
    private final QuizAttemptMapper quizAttemptMapper;
    private final WordMapper wordMapper;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public Map<String, Object> list(Long userId, int page, int size) {
        int p = Math.max(1, page);
        int s = Math.min(Math.max(size, 1), 50);
        List<Article> items = articleMapper.selectPage(userId, (p - 1) * s, s);
        int total = articleMapper.countByUser(userId);
        List<Map<String, Object>> rows = items.stream().map(a -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", a.getId());
            m.put("title", a.getTitle());
            m.put("wordCount", a.getWordCount());
            m.put("questionCount", a.getQuestionCount());
            m.put("source", a.getSource());
            m.put("difficulty", a.getDifficulty());
            m.put("createdAt", a.getCreatedAt());
            return m;
        }).toList();
        return Map.of("total", total, "items", rows);
    }

    /** 首页近 5 篇阅读记录（D-历史） */
    public List<Map<String, Object>> recent(Long userId, int limit) {
        int l = Math.min(Math.max(limit, 1), 10);
        List<Article> items = articleMapper.selectRecent(userId, l);
        List<Map<String, Object>> rows = new ArrayList<>();
        for (Article a : items) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", a.getId());
            m.put("title", a.getTitle());
            m.put("wordCount", a.getWordCount());
            m.put("questionCount", a.getQuestionCount());
            m.put("source", a.getSource());
            m.put("createdAt", a.getCreatedAt());
            rows.add(m);
        }
        return rows;
    }

    public Map<String, Object> detail(Long userId, Long articleId, String mode) {
        Article article = articleMapper.selectById(articleId, userId);
        if (article == null) {
            throw new BizException(ErrorCode.NOT_FOUND, "文章不存在");
        }
        boolean practice = "PRACTICE".equalsIgnoreCase(mode);
        QuizAttempt last = quizAttemptMapper.selectLast(userId, articleId);
        boolean revealAnswers = practice;

        // 目标词 + 收录态（word_id 已回填 = 已在生词本）
        List<ArticleWord> aws = articleWordMapper.selectByArticleId(articleId);
        List<Map<String, Object>> words = new ArrayList<>();
        for (ArticleWord aw : aws) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("wordId", aw.getWordId());
            m.put("text", aw.getWordText());
            m.put("hit", aw.getHit());
            m.put("occurrences", aw.getOccurrences());
            m.put("collected", aw.getWordId() != null);
            words.add(m);
        }

        // 题目（答案按规则脱敏）
        List<Map<String, Object>> questions = new ArrayList<>();
        questionMapper.selectByArticleId(articleId).forEach(q -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", q.getId());
            m.put("seq", q.getSeq());
            m.put("stem", q.getStem());
            m.put("options", parseOptions(q.getOptions()));
            m.put("answer", revealAnswers ? q.getAnswer() : null);
            m.put("evidence", revealAnswers ? q.getEvidence() : null);
            m.put("relatedWords", q.getRelatedWords() == null ? List.of()
                    : Arrays.stream(q.getRelatedWords().split(","))
                        .map(String::trim).filter(s -> !s.isEmpty()).toList());
            m.put("explanation", revealAnswers ? q.getExplanation() : null);
            questions.add(m);
        });

        Map<String, Object> articleMap = new LinkedHashMap<>();
        articleMap.put("id", article.getId());
        articleMap.put("title", article.getTitle());
        articleMap.put("content", article.getContent());
        articleMap.put("wordCount", article.getWordCount());
        articleMap.put("difficulty", article.getDifficulty());
        articleMap.put("source", article.getSource());
        articleMap.put("createdAt", article.getCreatedAt());

        Map<String, Object> data = new LinkedHashMap<>();
        data.put("article", articleMap);
        data.put("words", words);
        data.put("questions", questions);
        data.put("translations", parseTranslations(article.getTranslation()));
        data.put("lastAttempt", last == null ? null : attemptBrief(last));
        return data;
    }

    /** 中文对照：JSON 数组 → List；无数据或格式异常时返回空数组 */
    private List<String> parseTranslations(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json,
                    objectMapper.getTypeFactory().constructCollectionType(List.class, String.class));
        } catch (Exception e) {
            log.warn("parse translation failed: {}", e.getMessage());
            return List.of();
        }
    }

    public Map<String, Object> delete(Long userId, Long articleId) {
        if (articleMapper.softDelete(articleId, userId) == 0) {
            throw new BizException(ErrorCode.NOT_FOUND, "文章不存在");
        }
        return Map.of("ok", true);
    }

    private Map<String, Object> attemptBrief(QuizAttempt a) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("attemptId", a.getId());
        m.put("score", a.getScore());
        m.put("mode", a.getMode());
        m.put("createdAt", a.getCreatedAt());
        return m;
    }

    private List<Map<String, String>> parseOptions(String optionsJson) {
        try {
            return objectMapper.readValue(optionsJson,
                    objectMapper.getTypeFactory().constructCollectionType(
                            List.class, Map.class));
        } catch (Exception e) {
            log.warn("parse options failed: {}", e.getMessage());
            return List.of();
        }
    }
}
