package com.lexiverse.service;

import com.lexiverse.entity.User;
import com.lexiverse.mapper.*;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 仪表盘（DD-一 2.10） */
@Service
@RequiredArgsConstructor
public class DashboardService {

    private final WordMapper wordMapper;
    private final ArticleMapper articleMapper;
    private final GenTaskMapper genTaskMapper;
    private final QuizAttemptMapper quizAttemptMapper;
    private final ReviewLogMapper reviewLogMapper;
    private final UserMapper userMapper;
    private final ArticleService articleService;

    @Value("${lexiverse.quota.daily:20}")
    private int quotaDaily;

    public Map<String, Object> dashboard(Long userId) {
        User user = userMapper.selectById(userId);
        boolean sameDay = user != null && LocalDate.now().equals(user.getQuotaDate());
        int quotaUsed = sameDay ? user.getDailyQuotaUsed() : 0;

        Map<String, Object> data = new LinkedHashMap<>();
        data.put("wordTotal", wordMapper.countPage(userId, null, null));
        data.put("wordMastered", wordMapper.countMasteredByUser(userId));
        data.put("dueToday", wordMapper.countDueForReview(userId, LocalDate.now()));
        data.put("articleTotal", articleMapper.countByUser(userId));
        data.put("taskTotal", genTaskMapper.countByUser(userId));
        data.put("attemptTotal", quizAttemptMapper.countByUser(userId));
        data.put("reviewTotal", reviewLogMapper.countByUser(userId));
        data.put("quotaUsed", quotaUsed);
        data.put("quotaLimit", quotaDaily);
        data.put("recentArticles", articleService.recent(userId, 5));
        return data;
    }
}
