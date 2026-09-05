package com.lexiverse.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.lexiverse.common.BizException;
import com.lexiverse.common.ErrorCode;
import com.lexiverse.entity.Article;
import com.lexiverse.entity.Question;
import com.lexiverse.entity.QuizAttempt;
import com.lexiverse.mapper.ArticleMapper;
import com.lexiverse.mapper.QuestionMapper;
import com.lexiverse.mapper.QuizAttemptMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/**
 * 交卷判分（DD-一 2.8）：判分在服务端做，前端不参与（答案保密第 3 条）。
 * 事务：quiz_attempt 落库 + answers 明细 JSON（D-实战退出：未交卷不落库，此处只在交卷时写）。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class QuizService {

    private final ArticleMapper articleMapper;
    private final QuestionMapper questionMapper;
    private final QuizAttemptMapper quizAttemptMapper;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public static class SubmitRequest {
        public Long articleId;
        public String mode;               // EXAM / PRACTICE
        public Integer durationSeconds;
        public List<AnswerItem> answers;
    }

    public static class AnswerItem {
        public Long questionId;
        public String choice;
    }

    @Transactional
    public Map<String, Object> submit(Long userId, SubmitRequest req) {
        if (req == null || req.articleId == null) {
            throw new BizException(ErrorCode.BAD_PARAM, "缺少文章id");
        }
        String mode = req.mode == null ? "EXAM" : req.mode.toUpperCase();
        if (!mode.equals("EXAM") && !mode.equals("PRACTICE")) {
            throw new BizException(ErrorCode.BAD_PARAM, "mode 不合法");
        }
        Article article = articleMapper.selectById(req.articleId, userId);
        if (article == null) {
            throw new BizException(ErrorCode.NOT_FOUND, "文章不存在");
        }
        List<Question> questions = questionMapper.selectByArticleId(req.articleId);
        if (questions.isEmpty()) {
            throw new BizException(ErrorCode.BAD_PARAM, "该文章没有题目");
        }
        Map<Long, String> answerMap = new HashMap<>();
        if (req.answers != null) {
            for (AnswerItem a : req.answers) {
                if (a.questionId != null && a.choice != null && !a.choice.isBlank()) {
                    answerMap.put(a.questionId, a.choice.trim().toUpperCase());
                }
            }
        }

        // 服务端判分：以题目全集为准，未作答记错误
        List<Map<String, Object>> answerDetails = new ArrayList<>();
        List<Long> wrongQuestions = new ArrayList<>();
        int correct = 0;
        for (Question q : questions) {
            String choice = answerMap.get(q.getId());
            boolean isCorrect = q.getAnswer() != null && q.getAnswer().equalsIgnoreCase(choice);
            if (isCorrect) {
                correct++;
            } else {
                wrongQuestions.add(q.getId());
            }
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("questionId", q.getId());
            d.put("choice", choice);
            d.put("correct", isCorrect);
            answerDetails.add(d);
        }
        double score = Math.round(correct * 10000.0 / questions.size()) / 100.0;

        QuizAttempt attempt = new QuizAttempt();
        attempt.setUserId(userId);
        attempt.setArticleId(req.articleId);
        attempt.setMode(mode);
        attempt.setScore(java.math.BigDecimal.valueOf(score));
        attempt.setDurationSeconds(req.durationSeconds == null || req.durationSeconds < 0
                ? 0 : Math.min(req.durationSeconds, 24 * 3600));
        try {
            attempt.setAnswers(objectMapper.writeValueAsString(answerDetails));
        } catch (Exception e) {
            throw new BizException(ErrorCode.INTERNAL, "作答数据序列化失败");
        }
        quizAttemptMapper.insert(attempt);

        Map<String, Object> data = new LinkedHashMap<>();
        data.put("attemptId", attempt.getId());
        data.put("score", score);
        data.put("answers", answerDetails);
        data.put("wrongQuestions", wrongQuestions);
        return data;
    }

    /** 该文章历史做题记录（复盘回看） */
    public List<Map<String, Object>> attempts(Long userId, Long articleId) {
        Article article = articleMapper.selectById(articleId, userId);
        if (article == null) {
            throw new BizException(ErrorCode.NOT_FOUND, "文章不存在");
        }
        List<Map<String, Object>> rows = new ArrayList<>();
        for (QuizAttempt a : quizAttemptMapper.selectByArticle(userId, articleId)) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("attemptId", a.getId());
            m.put("score", a.getScore());
            m.put("mode", a.getMode());
            m.put("durationSeconds", a.getDurationSeconds());
            m.put("answers", parseAnswers(a.getAnswers()));
            m.put("createdAt", a.getCreatedAt());
            rows.add(m);
        }
        return rows;
    }

    private List<Map<String, Object>> parseAnswers(String json) {
        try {
            return objectMapper.readValue(json,
                    objectMapper.getTypeFactory().constructCollectionType(
                            List.class, Map.class));
        } catch (Exception e) {
            return List.of();
        }
    }
}
