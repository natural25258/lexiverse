package com.lexiverse.service;

import com.lexiverse.common.BizException;
import com.lexiverse.entity.Article;
import com.lexiverse.entity.ArticleWord;
import com.lexiverse.entity.Question;
import com.lexiverse.entity.QuizAttempt;
import com.lexiverse.mapper.ArticleMapper;
import com.lexiverse.mapper.ArticleWordMapper;
import com.lexiverse.mapper.QuestionMapper;
import com.lexiverse.mapper.QuizAttemptMapper;
import com.lexiverse.mapper.WordMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.when;

/**
 * 阅读页组装 + 答案脱敏的回归测试。
 *
 * 这是产品最不能出错的地方：
 * 实战模式一旦把 answer 带到前端，学生按 F12 就能看到答案，
 * 整个"模拟考试"的卖点当场归零。
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class ArticleServiceTest {

    @Mock ArticleMapper articleMapper;
    @Mock ArticleWordMapper articleWordMapper;
    @Mock QuestionMapper questionMapper;
    @Mock QuizAttemptMapper quizAttemptMapper;
    @Mock WordMapper wordMapper;

    @InjectMocks ArticleService articleService;

    private static final Long UID = 1L;
    private static final Long AID = 10L;

    @BeforeEach
    void setUp() {
        Article article = new Article();
        article.setId(AID);
        article.setUserId(UID);
        article.setTitle("A Quiet Town");
        article.setContent("They advocate for change.");
        article.setWordCount(120);
        article.setDifficulty("CET6");
        article.setSource("GENERATE");
        article.setCreatedAt(LocalDateTime.now());

        ArticleWord aw = new ArticleWord();
        aw.setArticleId(AID);
        aw.setWordId(100L);
        aw.setWordText("advocate");
        aw.setHit(1);
        aw.setOccurrences(1);

        Question q = new Question();
        q.setId(500L);
        q.setArticleId(AID);
        q.setSeq(1);
        q.setStem("What is the author's attitude?");
        q.setOptions("[{\"key\":\"A\",\"text\":\"supportive\"},{\"key\":\"B\",\"text\":\"doubtful\"},"
                + "{\"key\":\"C\",\"text\":\"angry\"},{\"key\":\"D\",\"text\":\"neutral\"}]");
        q.setAnswer("A");
        q.setEvidence("They advocate for change.");
        q.setExplanation("A 是原文的同义改写");
        q.setRelatedWords("advocate, change");

        QuizAttempt attempt = new QuizAttempt();
        attempt.setId(900L);
        attempt.setScore(BigDecimal.valueOf(80));
        attempt.setMode("EXAM");
        attempt.setCreatedAt(LocalDateTime.now());

        when(articleMapper.selectById(AID, UID)).thenReturn(article);
        when(articleWordMapper.selectByArticleId(AID)).thenReturn(List.of(aw));
        when(questionMapper.selectByArticleId(AID)).thenReturn(List.of(q));
        when(quizAttemptMapper.selectLast(UID, AID)).thenReturn(attempt);
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> firstQuestion(Map<String, Object> data) {
        return ((List<Map<String, Object>>) data.get("questions")).get(0);
    }

    @Nested
    @DisplayName("答案脱敏")
    class AnswerMasking {

        @Test
        @DisplayName("EXAM 模式：answer / evidence / explanation 必须为 null")
        void examHidesAnswers() {
            Map<String, Object> q = firstQuestion(articleService.detail(UID, AID, "EXAM"));

            // key 必须存在（前端靠它判断字段），值必须为 null
            assertThat(q).containsKey("answer");
            assertThat(q.get("answer")).isNull();
            assertThat(q).containsKey("evidence");
            assertThat(q.get("evidence")).isNull();
            assertThat(q).containsKey("explanation");
            assertThat(q.get("explanation")).isNull();
        }

        @Test
        @DisplayName("PRACTICE 模式：答案正常返回")
        void practiceRevealsAnswers() {
            Map<String, Object> q = firstQuestion(articleService.detail(UID, AID, "PRACTICE"));

            assertThat(q.get("answer")).isEqualTo("A");
            assertThat(q.get("evidence")).isEqualTo("They advocate for change.");
            assertThat(q.get("explanation")).isEqualTo("A 是原文的同义改写");
        }

        @Test
        @DisplayName("mode 大小写不敏感")
        void modeIsCaseInsensitive() {
            Map<String, Object> lower = firstQuestion(articleService.detail(UID, AID, "exam"));
            assertThat(lower.get("answer")).isNull();

            Map<String, Object> upper = firstQuestion(articleService.detail(UID, AID, "practice"));
            assertThat(upper.get("answer")).isEqualTo("A");
        }

        @Test
        @DisplayName("mode 为 null 或未知值：一律按 EXAM 脱敏（安全默认）")
        void unknownModeIsMasked() {
            assertThat(firstQuestion(articleService.detail(UID, AID, null)).get("answer")).isNull();
            assertThat(firstQuestion(articleService.detail(UID, AID, "")).get("answer")).isNull();
            assertThat(firstQuestion(articleService.detail(UID, AID, "REVIEW")).get("answer")).isNull();
            assertThat(firstQuestion(articleService.detail(UID, AID, "EXAM ")).get("answer")).isNull();
        }

        @Test
        @DisplayName("即使已有交卷记录，EXAM 模式仍然脱敏（重考不泄露）")
        void attemptExistsButStillMasked() {
            Map<String, Object> data = articleService.detail(UID, AID, "EXAM");

            assertThat(data.get("lastAttempt")).isNotNull();
            assertThat(firstQuestion(data).get("answer")).isNull();
        }
    }

    @Nested
    @DisplayName("数据组装")
    class Assembly {

        @Test
        @DisplayName("选项 JSON 被解析成结构化列表")
        @SuppressWarnings("unchecked")
        void optionsParsed() {
            Map<String, Object> q = firstQuestion(articleService.detail(UID, AID, "EXAM"));
            List<Map<String, String>> options = (List<Map<String, String>>) q.get("options");

            assertThat(options).hasSize(4);
            assertThat(options.get(0)).containsEntry("key", "A").containsEntry("text", "supportive");
        }

        @Test
        @DisplayName("relatedWords 逗号串被拆成数组并去除空白")
        void relatedWordsSplit() {
            Map<String, Object> q = firstQuestion(articleService.detail(UID, AID, "EXAM"));
            assertThat((List<String>) q.get("relatedWords")).containsExactly("advocate", "change");
        }

        @Test
        @DisplayName("文章与目标词信息完整")
        void articleAndWordsPresent() {
            Map<String, Object> data = articleService.detail(UID, AID, "EXAM");

            assertThat(data.get("article")).isNotNull();
            assertThat((List<?>) data.get("words")).hasSize(1);
        }

        @Test
        @DisplayName("文章不存在时抛 BizException")
        void notFound() {
            when(articleMapper.selectById(anyLong(), anyLong())).thenReturn(null);

            assertThatThrownBy(() -> articleService.detail(UID, 999L, "EXAM"))
                    .isInstanceOf(BizException.class);
        }

        @Test
        @DisplayName("中文对照：JSON 数组被解析为列表下发")
        @SuppressWarnings("unchecked")
        void translationsParsed() {
            Article a = new Article();
            a.setId(AID);
            a.setTitle("t");
            a.setContent("p1\n\np2");
            a.setTranslation("[\"第一段\",\"第二段\"]");
            when(articleMapper.selectById(AID, UID)).thenReturn(a);

            Map<String, Object> data = articleService.detail(UID, AID, "PRACTICE");

            assertThat((List<String>) data.get("translations"))
                    .containsExactly("第一段", "第二段");
        }

        @Test
        @DisplayName("中文对照：为空或格式损坏时返回空数组，不影响接口")
        void translationsFallback() {
            Article a = new Article();
            a.setId(AID);
            a.setTitle("t");
            a.setContent("p1");
            a.setTranslation("not json");
            when(articleMapper.selectById(AID, UID)).thenReturn(a);

            Map<String, Object> data = articleService.detail(UID, AID, "EXAM");

            assertThat((List<String>) data.get("translations")).isEmpty();
        }
    }

    @Nested
    @DisplayName("脏数据容错")
    class DirtyData {

        @Test
        @DisplayName("选项 JSON 非法时不抛异常，返回空列表")
        void brokenOptionsJson() {
            Question bad = new Question();
            bad.setId(501L);
            bad.setSeq(1);
            bad.setStem("broken");
            bad.setOptions("this is not json");
            bad.setAnswer("A");
            when(questionMapper.selectByArticleId(AID)).thenReturn(List.of(bad));

            Map<String, Object> q = firstQuestion(articleService.detail(UID, AID, "EXAM"));

            assertThat((List<?>) q.get("options")).isEmpty();
        }

        @Test
        @DisplayName("relatedWords 为 null 时返回空数组而不是崩溃")
        void nullRelatedWords() {
            Question q2 = new Question();
            q2.setId(502L);
            q2.setSeq(1);
            q2.setStem("s");
            q2.setOptions("[]");
            q2.setAnswer("A");
            q2.setRelatedWords(null);
            when(questionMapper.selectByArticleId(AID)).thenReturn(List.of(q2));

            Map<String, Object> q = firstQuestion(articleService.detail(UID, AID, "EXAM"));

            assertThat((List<?>) q.get("relatedWords")).isEmpty();
        }
    }
}
