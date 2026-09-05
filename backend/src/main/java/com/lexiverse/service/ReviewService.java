package com.lexiverse.service;

import com.lexiverse.common.BizException;
import com.lexiverse.common.ErrorCode;
import com.lexiverse.entity.ReviewLog;
import com.lexiverse.entity.Word;
import com.lexiverse.mapper.ArticleWordMapper;
import com.lexiverse.mapper.ReviewLogMapper;
import com.lexiverse.mapper.WordMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.*;

/**
 * 复习反馈（DD-一 2.9 + DD-二 5.2）。
 *
 * 三档反馈：quality ∈ {5 记得牢, 3 模糊, 1 忘了}，SM-2 即时计算并落库
 * （B4：交卷/反馈时同步更新，复盘页只展示不算调度）。
 * 批量错题复习（P4）：词不在生词本先收录（source=reading）再执行，quality 固定 1。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ReviewService {

    private final WordMapper wordMapper;
    private final ReviewLogMapper reviewLogMapper;
    private final ArticleWordMapper articleWordMapper;
    private final Sm2Service sm2Service;

    private static final Set<Integer> VALID_QUALITY = Set.of(5, 3, 1);

    public static class ReviewRequest {
        public Long wordId;
        public Integer quality;
        public Long articleId;      // 可选：反馈来源文章，落 review_log
    }

    public static class BatchRequest {
        public List<String> wordTexts;
        public Integer quality;
        public Long articleId;      // 可选：复盘页传入，收录后回填 article_word
    }

    @Transactional
    public Map<String, Object> review(Long userId, ReviewRequest req) {
        if (req == null || req.wordId == null || req.quality == null
                || !VALID_QUALITY.contains(req.quality)) {
            throw new BizException(ErrorCode.BAD_PARAM, "quality 须为 5/3/1");
        }
        Word word = wordMapper.selectById(req.wordId, userId);
        if (word == null) {
            throw new BizException(ErrorCode.NOT_FOUND, "生词不存在");
        }
        return applyReview(userId, word, req.quality, req.articleId);
    }

    /**
     * 错题目标词一键复习（DD-二 5.2）：
     * 词在生词本 → SM-2 重置；不在 → 先收录（source=reading）再执行。
     */
    @Transactional
    public Map<String, Object> batch(Long userId, BatchRequest req) {
        if (req == null || req.wordTexts == null || req.wordTexts.isEmpty()) {
            throw new BizException(ErrorCode.BAD_PARAM, "wordTexts 不能为空");
        }
        if (req.wordTexts.size() > 50) {
            throw new BizException(ErrorCode.BAD_PARAM, "单次批量上限 50 词");
        }
        int quality = req.quality == null ? 1 : req.quality;
        if (!VALID_QUALITY.contains(quality)) {
            throw new BizException(ErrorCode.BAD_PARAM, "quality 须为 5/3/1");
        }

        int scheduled = 0;
        int collected = 0;
        LocalDate earliest = null;
        for (String raw : req.wordTexts) {
            String text = raw == null ? "" : raw.trim().toLowerCase();
            if (text.isEmpty() || !text.matches("[a-zA-Z'-]+")) {
                continue;
            }
            Word word = wordMapper.selectByUserAndText(userId, text);
            boolean isNew = false;
            if (word == null) {
                // 不在生词本（或软删未复活）：先收录再复习
                Word existing = wordMapper.selectIncludeDeleted(userId, text);
                if (existing != null) {
                    wordMapper.revive(existing.getId(), userId, existing.getDefinition());
                    word = wordMapper.selectById(existing.getId(), userId);
                } else {
                    Word w = new Word();
                    w.setUserId(userId);
                    w.setText(text);
                    w.setSource("reading");
                    wordMapper.insert(w);
                    word = wordMapper.selectById(w.getId(), userId);
                    isNew = true;
                }
            }
            if (word == null) {
                continue;   // 极端并发下丢失，跳过该词
            }
            Map<String, Object> result = applyReview(userId, word, quality, req.articleId);
            scheduled++;
            if (isNew) collected++;
            // 收录后回填 article_word（探索目标词 → 生词本关联）
            if (isNew && req.articleId != null) {
                articleWordMapper.backfillWordId(req.articleId, text, word.getId());
            }
            LocalDate next = LocalDate.parse((String) result.get("nextReviewDate"));
            if (earliest == null || next.isBefore(earliest)) {
                earliest = next;
            }
        }
        if (scheduled == 0) {
            throw new BizException(ErrorCode.BAD_PARAM, "未解析到有效单词");
        }
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("scheduled", scheduled);
        data.put("collected", collected);
        data.put("nextReviewDate", earliest == null ? LocalDate.now().plusDays(1) : earliest);
        return data;
    }

    /** 近 N 天复习量趋势（看板折线） */
    public List<Map<String, Object>> stats(Long userId, int days) {
        int d = Math.min(Math.max(days, 1), 90);
        List<Map<String, Object>> rows = reviewLogMapper.countDaily(
                userId, LocalDate.now().minusDays(d - 1L));
        // 补零：无复习的日期也返回 0，前端折线不断线
        Map<LocalDate, Integer> byDay = new LinkedHashMap<>();
        for (Map<String, Object> r : rows) {
            Object day = r.get("day");
            if (day != null) {
                LocalDate date = day instanceof java.sql.Date sd ? sd.toLocalDate()
                        : LocalDate.parse(day.toString().substring(0, 10));
                byDay.put(date, ((Number) r.get("cnt")).intValue());
            }
        }
        List<Map<String, Object>> filled = new ArrayList<>();
        for (int i = d - 1; i >= 0; i--) {
            LocalDate date = LocalDate.now().minusDays(i);
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("date", date.toString());
            m.put("count", byDay.getOrDefault(date, 0));
            filled.add(m);
        }
        return filled;
    }

    private Map<String, Object> applyReview(Long userId, Word word, int quality, Long articleId) {
        double easiness = word.getEasiness() == null ? 2.5 : word.getEasiness();
        int interval = word.getIntervalDays() == null ? 0 : word.getIntervalDays();
        int reps = word.getReps() == null ? 0 : word.getReps();

        Sm2Service.ReviewResult r = sm2Service.schedule(easiness, interval, reps, quality);
        wordMapper.updateReviewState(word.getId(), userId, r.easiness, r.intervalDays,
                r.reps, r.nextReviewDate, r.status);

        ReviewLog log = new ReviewLog();
        log.setUserId(userId);
        log.setWordId(word.getId());
        log.setArticleId(articleId);
        log.setQuality(quality);
        log.setPrevInterval(interval);
        log.setNewInterval(r.intervalDays);
        reviewLogMapper.insert(log);

        Map<String, Object> data = new LinkedHashMap<>();
        data.put("wordId", word.getId());
        data.put("nextReviewDate", r.nextReviewDate.toString());
        data.put("intervalDays", r.intervalDays);
        data.put("status", r.status);
        return data;
    }
}
