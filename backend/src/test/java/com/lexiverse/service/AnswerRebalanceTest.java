package com.lexiverse.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.lexiverse.entity.Question;
import com.lexiverse.mapper.ArticleMapper;
import com.lexiverse.mapper.ArticleWordMapper;
import com.lexiverse.mapper.GenTaskMapper;
import com.lexiverse.mapper.PromptTemplateMapper;
import com.lexiverse.mapper.QuestionMapper;
import com.lexiverse.mapper.UserMapper;
import com.lexiverse.mapper.WordMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.Mockito.mock;

/**
 * 正确答案分布均衡化（rebalanceAnswers）测试。
 *
 * <p>模型有强烈的"答案放前面"倾向，实测 A/B 占比远高于 25%。
 * 这里锁住三件事：分布均衡、答案与选项依然对应、解析里引用的选项字母跟着换。
 */
class AnswerRebalanceTest {

    private final ObjectMapper mapper = new ObjectMapper();

    private GeneratePipeline newPipeline() {
        return new GeneratePipeline(
                mock(GenTaskMapper.class),
                mock(WordMapper.class),
                mock(UserMapper.class),
                mock(ArticleMapper.class),
                mock(ArticleWordMapper.class),
                mock(QuestionMapper.class),
                mock(PromptTemplateMapper.class),
                mock(LlmService.class),
                mock(TransactionTemplate.class)
        );
    }

    /** 造一道四选项题：正确答案固定放在 A，选项文本带 id 便于追踪 */
    private Question question(String id, String explanation) {
        Question q = new Question();
        q.setStem("stem-" + id);
        q.setOptions("[{\"key\":\"A\",\"text\":\"correct-" + id + "\"},"
                + "{\"key\":\"B\",\"text\":\"wrong-b-" + id + "\"},"
                + "{\"key\":\"C\",\"text\":\"wrong-c-" + id + "\"},"
                + "{\"key\":\"D\",\"text\":\"wrong-d-" + id + "\"}]");
        q.setAnswer("A");
        q.setExplanation(explanation);
        return q;
    }

    private List<Question> batch(int n, String explanation) {
        List<Question> list = new ArrayList<>();
        for (int i = 0; i < n; i++) list.add(question(String.valueOf(i), explanation));
        return list;
    }

    private Map<String, Integer> answerCounts(List<Question> questions) {
        Map<String, Integer> counts = new HashMap<>();
        for (Question q : questions) counts.merge(q.getAnswer(), 1, Integer::sum);
        return counts;
    }

    @Test
    @DisplayName("20 道题：四个选项各出现 5 次")
    void distributionIsEvenForTwentyQuestions() {
        List<Question> questions = batch(20, "A 是正确答案");
        newPipeline().rebalanceAnswers(questions);

        Map<String, Integer> counts = answerCounts(questions);
        assertThat(counts).containsOnlyKeys("A", "B", "C", "D");
        assertThat(counts.values()).allMatch(c -> c == 5, "每个选项各 5 次");
    }

    @Test
    @DisplayName("5 道题：各选项次数相差不超过 1")
    void distributionIsBalancedWithinOne() {
        List<Question> questions = batch(5, "A 是正确答案");
        newPipeline().rebalanceAnswers(questions);

        Map<String, Integer> counts = answerCounts(questions);
        int max = counts.values().stream().mapToInt(Integer::intValue).max().orElse(0);
        int min = counts.values().stream().mapToInt(Integer::intValue).min().orElse(0);
        assertThat(max - min).isLessThanOrEqualTo(1);
    }

    @Test
    @DisplayName("重排后 answer 指向的选项文本仍是原来的正确项")
    void answerStillPointsToCorrectText() throws Exception {
        List<Question> questions = batch(12, "A 是正确答案");
        newPipeline().rebalanceAnswers(questions);

        for (Question q : questions) {
            String id = q.getStem().substring("stem-".length());
            JsonNode arr = mapper.readTree(q.getOptions());
            assertThat(arr).hasSize(4);

            String textAtAnswer = null;
            for (JsonNode o : arr) {
                if (o.path("key").asText().equals(q.getAnswer())) textAtAnswer = o.path("text").asText();
            }
            assertThat(textAtAnswer).isEqualTo("correct-" + id);
        }
    }

    @Test
    @DisplayName("解析里引用的选项字母跟着重映射")
    void explanationLettersAreRemapped() {
        List<Question> questions = batch(8, "A 是正确答案，B 与原文相反。");
        newPipeline().rebalanceAnswers(questions);

        for (Question q : questions) {
            String ex = q.getExplanation();
            String newKey = q.getAnswer();
            // 解析开头原本写的是「A 是正确答案」，重排后应换成新的答案字母
            assertThat(ex).startsWith(newKey + " 是正确答案");
            if (!"A".equals(newKey)) {
                assertThat(ex).doesNotStartWith("A 是正确答案");
            }
        }
    }

    @Test
    @DisplayName("空列表与 null 不报错")
    void emptyInputIsSafe() {
        GeneratePipeline pipeline = newPipeline();
        assertThatCode(() -> pipeline.rebalanceAnswers(null)).doesNotThrowAnyException();
        assertThatCode(() -> pipeline.rebalanceAnswers(new ArrayList<>())).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("选项不是合法 JSON 时保持原样，不影响其他题")
    void malformedOptionsAreLeftUntouched() {
        Question bad = new Question();
        bad.setStem("bad");
        bad.setOptions("not-json");
        bad.setAnswer("A");

        List<Question> questions = new ArrayList<>();
        questions.add(bad);
        questions.addAll(batch(3, "A 是正确答案"));

        GeneratePipeline pipeline = newPipeline();
        assertThatCode(() -> pipeline.rebalanceAnswers(questions)).doesNotThrowAnyException();
        assertThat(bad.getAnswer()).isEqualTo("A");
        assertThat(bad.getOptions()).isEqualTo("not-json");
    }
}
