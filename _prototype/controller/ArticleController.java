package com.lexiverse.controller;

import com.lexiverse.entity.Article;
import com.lexiverse.mapper.*;
import com.lexiverse.service.Sm2Service;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/articles")
@RequiredArgsConstructor
public class ArticleController {

    private final ArticleMapper articleMapper;
    private final ArticleWordMapper articleWordMapper;
    private final WordMapper wordMapper;
    private final GenTaskMapper genTaskMapper;
    private final ReviewLogMapper reviewLogMapper;
    private final Sm2Service sm2Service;

    private static final Long USER_ID = 1L;

    @GetMapping
    public Map<String, Object> list(@RequestParam(defaultValue = "1") int page,
                                     @RequestParam(defaultValue = "20") int size) {
        List<Article> items = articleMapper.selectPage(USER_ID, (page - 1) * size, size);
        int total = articleMapper.countByUser(USER_ID);
        return Map.of("total", total, "items", items);
    }

    @GetMapping("/{id}")
    public Map<String, Object> detail(@PathVariable Long id) {
        Article article = articleMapper.selectById(id);
        if (article == null) {
            throw new IllegalArgumentException("article not found");
        }
        List<Long> wordIds = articleWordMapper.selectWordIds(id);
        List<com.lexiverse.entity.Word> words = wordIds.isEmpty()
                ? List.of() : wordMapper.selectByIds(wordIds);
        return Map.of("article", article, "words", words);
    }

    /** 阅读中点词反馈：body {"wordId":1, "articleId":2, "quality":4} */
    @PostMapping("/review")
    public Map<String, Object> review(@RequestBody Map<String, Object> body) {
        Long wordId = ((Number) body.get("wordId")).longValue();
        int quality = ((Number) body.get("quality")).intValue();
        Long articleId = body.get("articleId") == null ? null
                : ((Number) body.get("articleId")).longValue();

        com.lexiverse.entity.Word word = wordMapper.selectById(wordId);
        if (word == null) {
            throw new IllegalArgumentException("word not found");
        }
        double easiness = word.getEasiness() == null ? 2.5 : word.getEasiness();
        int interval = word.getIntervalDays() == null ? 0 : word.getIntervalDays();
        int reps = word.getReps() == null ? 0 : word.getReps();

        Sm2Service.ReviewResult result = sm2Service.schedule(easiness, interval, reps, quality);
        wordMapper.updateReviewState(wordId, result.easiness, result.intervalDays,
                result.reps, result.nextReviewDate, result.status);
        reviewLogMapper.insert(USER_ID, wordId, articleId, quality, interval, result.intervalDays);

        return Map.of(
                "nextReviewDate", result.nextReviewDate.toString(),
                "intervalDays", result.intervalDays,
                "status", result.status
        );
    }

    @DeleteMapping("/{id}")
    public Map<String, Object> delete(@PathVariable Long id) {
        articleMapper.softDelete(id, USER_ID);
        return Map.of("ok", true);
    }
}
