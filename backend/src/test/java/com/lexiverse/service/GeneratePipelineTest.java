package com.lexiverse.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.lexiverse.entity.ArticleWord;
import com.lexiverse.mapper.ArticleMapper;
import com.lexiverse.mapper.ArticleWordMapper;
import com.lexiverse.mapper.GenTaskMapper;
import com.lexiverse.mapper.PromptTemplateMapper;
import com.lexiverse.mapper.QuestionMapper;
import com.lexiverse.mapper.UserMapper;
import com.lexiverse.mapper.WordMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

/**
 * 生成流水线的解析与硬校验测试。
 *
 * 这一段是"不信 LLM 自觉"的第一道闸门：
 * 模型的输出格式、答案合法性、evidence 是否真实来自正文、目标词命中率，
 * 全靠 parseAndValidate 挡住。它算错，用户就会读到一篇没有目标词的文章。
 */
class GeneratePipelineTest {

    private GeneratePipeline pipeline;

    private static final String PASSAGE =
            "They advocate for change every year. The old bridge held through the storm. "
                    + "Nobody expected the town to recover so quickly.";

    private static final String EVIDENCE = "They advocate for change every year.";

    private static final int QUIZ_COUNT = 5;

    @BeforeEach
    void setUp() {
        pipeline = new GeneratePipeline(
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
        ReflectionTestUtils.setField(pipeline, "quizCount", QUIZ_COUNT);
    }

    // ---------- 构造 LLM 输出 ----------

    private String json(int questionCount, String answer, String evidence) {
        StringBuilder qs = new StringBuilder();
        for (int i = 0; i < questionCount; i++) {
            if (i > 0) qs.append(',');
            qs.append("{\"stem\":\"Question ").append(i)
              .append("\",\"options\":[")
              .append("{\"key\":\"A\",\"text\":\"supportive\"},")
              .append("{\"key\":\"B\",\"text\":\"doubtful\"},")
              .append("{\"key\":\"C\",\"text\":\"angry\"},")
              .append("{\"key\":\"D\",\"text\":\"neutral\"}],")
              .append("\"answer\":\"").append(answer).append("\",")
              .append("\"evidence\":\"").append(evidence).append("\",")
              .append("\"relatedWords\":[\"advocate\"],")
              .append("\"explanation\":\"because\"}");
        }
        return "{\"title\":\"A Quiet Town\",\"passage\":\"" + PASSAGE
                + "\",\"questions\":[" + qs + "]}";
    }

    private String validJson() {
        return json(QUIZ_COUNT, "A", EVIDENCE);
    }

    /** 在合法输出上追加 translations 字段 */
    private String withTranslations(String arrLiteral) {
        String base = validJson();
        return base.substring(0, base.length() - 1) + ",\"translations\":" + arrLiteral + "}";
    }

    @Test
    @DisplayName("译文条数与段落数一致 → 采纳并序列化")
    void translationsAccepted() {
        // 测试正文为单段，故 1 条译文即匹配
        GeneratePipeline.ParsedArticle p =
                pipeline.parseAndValidate(withTranslations("[\"第一段译文\"]"), targets("advocate"));

        assertThat(p).isNotNull();
        assertThat(p.translationsJson).isNotNull();
        assertThat(p.translationsJson).contains("第一段译文");
    }

    @Test
    @DisplayName("译文条数与段落数不符 → 丢弃译文，文章仍可用")
    void translationsMismatchDropped() {
        GeneratePipeline.ParsedArticle p =
                pipeline.parseAndValidate(withTranslations("[\"甲\",\"乙\",\"丙\"]"), targets("advocate"));

        assertThat(p).isNotNull();                 // 不能因为译文作废整篇
        assertThat(p.translationsJson).isNull();
        assertThat(p.questions).hasSize(QUIZ_COUNT);
    }

    @Test
    @DisplayName("没有 translations 字段 → 正常解析，译文为 null")
    void translationsAbsent() {
        GeneratePipeline.ParsedArticle p =
                pipeline.parseAndValidate(validJson(), targets("advocate"));

        assertThat(p).isNotNull();
        assertThat(p.translationsJson).isNull();
    }

    @Test
    @DisplayName("译文含空串 → 丢弃")
    void translationsWithBlankDropped() {
        GeneratePipeline.ParsedArticle p =
                pipeline.parseAndValidate(withTranslations("[\"  \"]"), targets("advocate"));

        assertThat(p).isNotNull();
        assertThat(p.translationsJson).isNull();
    }

    private List<GeneratePipeline.TargetWord> targets(String... words) {
        return java.util.Arrays.stream(words)
                .map(w -> new GeneratePipeline.TargetWord(w, null, 1L))
                .toList();
    }

    // ---------- 正常路径 ----------

    @Test
    @DisplayName("合法输出：解析成功，标题正文题目齐全")
    void parsesValidOutput() {
        GeneratePipeline.ParsedArticle p =
                pipeline.parseAndValidate(validJson(), targets("advocate", "resilience"));

        assertThat(p).isNotNull();
        assertThat(p.title).isEqualTo("A Quiet Town");
        assertThat(p.passage).contains("advocate");
        assertThat(p.questions).hasSize(QUIZ_COUNT);
    }

    @Test
    @DisplayName("命中率按词数正确计算：2 个目标词命中 1 个 → 0.5")
    void hitRatioComputed() {
        GeneratePipeline.ParsedArticle p =
                pipeline.parseAndValidate(validJson(), targets("advocate", "resilience"));

        assertThat(p.hitRatio).isEqualTo(0.5);
        assertThat(p.articleWords).hasSize(2);
        assertThat(p.articleWords.get(0).getHit()).isEqualTo(1);
        assertThat(p.articleWords.get(1).getHit()).isZero();
        assertThat(p.articleWords.get(1).getOccurrences()).isZero();
    }

    @Test
    @DisplayName("全部命中 → 1.0")
    void allHit() {
        GeneratePipeline.ParsedArticle p =
                pipeline.parseAndValidate(validJson(), targets("advocate"));

        assertThat(p.hitRatio).isEqualTo(1.0);
    }

    @Test
    @DisplayName("词形变化也算命中（advocate / Advocate）")
    void inflectedFormsHit() {
        GeneratePipeline.ParsedArticle p =
                pipeline.parseAndValidate(validJson(), targets("advocates"));

        assertThat(p.hitRatio).isEqualTo(1.0);
    }

    @Test
    @DisplayName("命中词的上下文句子被记录下来")
    void contextSentenceCaptured() {
        GeneratePipeline.ParsedArticle p =
                pipeline.parseAndValidate(validJson(), targets("advocate"));

        assertThat(p.articleWords.get(0).getContextSentence()).contains("advocate");
    }

    @Test
    @DisplayName("目标词为空的探索模式：命中率 0，不崩溃")
    void emptyTargets() {
        GeneratePipeline.ParsedArticle p = pipeline.parseAndValidate(validJson(), List.of());

        assertThat(p).isNotNull();
        assertThat(p.hitRatio).isZero();
        assertThat(p.articleWords).isEmpty();
    }

    // ---------- 抗噪声 ----------

    @Test
    @DisplayName("剥掉 <think> 思维链和 ```json 代码围栏")
    void stripsThinkAndFence() {
        String noisy = "<think>let me plan this out</think>\n```json\n" + validJson() + "\n```";

        GeneratePipeline.ParsedArticle p =
                pipeline.parseAndValidate(noisy, targets("advocate"));

        assertThat(p).isNotNull();
        assertThat(p.passage).doesNotContain("think");
    }

    @Test
    @DisplayName("前后夹带解释文字也能提取出 JSON")
    void extractsJsonFromProse() {
        String noisy = "Here is the article you asked for:\n" + validJson() + "\nHope it helps!";

        assertThat(pipeline.parseAndValidate(noisy, targets("advocate"))).isNotNull();
    }

    // ---------- 硬校验：以下每条都必须返回 null ----------

    @Nested
    @DisplayName("硬校验拒绝")
    class Rejects {

        @Test
        @DisplayName("题目数量不符")
        void wrongQuestionCount() {
            assertThat(pipeline.parseAndValidate(json(4, "A", EVIDENCE), targets("advocate"))).isNull();
        }

        @Test
        @DisplayName("evidence 不是正文原文（LLM 编造定位句）")
        void evidenceNotInPassage() {
            String fake = json(QUIZ_COUNT, "A", "This sentence does not exist in the passage.");
            assertThat(pipeline.parseAndValidate(fake, targets("advocate"))).isNull();
        }

        @Test
        @DisplayName("answer 不在选项里")
        void answerNotInOptions() {
            assertThat(pipeline.parseAndValidate(json(QUIZ_COUNT, "E", EVIDENCE), targets("advocate"))).isNull();
        }

        @Test
        @DisplayName("标题为空")
        void blankTitle() {
            String noTitle = validJson().replace("\"title\":\"A Quiet Town\"", "\"title\":\"\"");
            assertThat(pipeline.parseAndValidate(noTitle, targets("advocate"))).isNull();
        }

        @Test
        @DisplayName("正文为空")
        void blankPassage() {
            String noPassage = validJson().replace("\"passage\":\"" + PASSAGE + "\"", "\"passage\":\"\"");
            assertThat(pipeline.parseAndValidate(noPassage, targets("advocate"))).isNull();
        }

        @Test
        @DisplayName("选项不是 4 个")
        void wrongOptionCount() {
            String bad = validJson().replace(
                    "{\"key\":\"D\",\"text\":\"neutral\"}", "{\"key\":\"D\",\"text\":\"\"}");
            assertThat(pipeline.parseAndValidate(bad, targets("advocate"))).isNull();
        }

        @Test
        @DisplayName("选项 key 重复")
        void duplicateOptionKeys() {
            String bad = validJson().replace("{\"key\":\"B\"", "{\"key\":\"A\"");
            assertThat(pipeline.parseAndValidate(bad, targets("advocate"))).isNull();
        }

        @Test
        @DisplayName("完全不是 JSON")
        void garbage() {
            assertThat(pipeline.parseAndValidate("I cannot help with that.", targets("advocate"))).isNull();
        }

        @Test
        @DisplayName("null 输入")
        void nullInput() {
            assertThat(pipeline.parseAndValidate(null, targets("advocate"))).isNull();
        }
    }

    // ---------- 标记注入 ----------

    @Nested
    @DisplayName("[[标记]] 注入")
    class Marks {

        @Test
        @DisplayName("目标词及其词形被包上 [[ ]]")
        void marksTargetForms() {
            String marked = pipeline.injectMarks(
                    "They advocate and she advocated yesterday.", targets("advocate"));

            assertThat(marked).isEqualTo("They [[advocate]] and she [[advocated]] yesterday.");
        }

        @Test
        @DisplayName("非目标词原样保留")
        void leavesOtherWords() {
            String marked = pipeline.injectMarks("The bridge held.", targets("advocate"));

            assertThat(marked).isEqualTo("The bridge held.");
        }

        @Test
        @DisplayName("多个目标词各自标记")
        void multipleTargets() {
            String marked = pipeline.injectMarks(
                    "We advocate resilience.", targets("advocate", "resilience"));

            assertThat(marked).isEqualTo("We [[advocate]] [[resilience]].");
        }
    }

    // ---------- 句子与词表渲染 ----------

    @Test
    @DisplayName("firstSentenceOf 返回包含该词的句子")
    void firstSentence() {
        String s = pipeline.firstSentenceOf(PASSAGE, "bridge");

        assertThat(s).isEqualTo("The old bridge held through the storm.");
    }

    @Test
    @DisplayName("firstSentenceOf 找不到时返回 null")
    void firstSentenceMissing() {
        assertThat(pipeline.firstSentenceOf(PASSAGE, "elephant")).isNull();
    }

    @Test
    @DisplayName("renderWords 输出「词（释义）」格式")
    void renderWordsFormat() {
        String rendered = pipeline.renderWords(List.of(
                new GeneratePipeline.TargetWord("advocate", "提倡", 1L),
                new GeneratePipeline.TargetWord("resilience", null, 2L)));

        assertThat(rendered).isEqualTo("- advocate（提倡）\n- resilience");
    }

    // ---------- 序列化回归 ----------

    @Test
    @DisplayName("parsed 的题目 options 是合法 JSON（前端要直接解析）")
    void optionsAreValidJson() throws Exception {
        GeneratePipeline.ParsedArticle p = pipeline.parseAndValidate(validJson(), targets("advocate"));

        String options = p.questions.get(0).getOptions();
        ObjectMapper mapper = new ObjectMapper();

        assertThat(mapper.readTree(options).isArray()).isTrue();
        assertThat(mapper.readTree(options)).hasSize(4);
    }

    // ---------- 目标词分布（防堆词） ----------

    @Test
    @DisplayName("单段上限：15 个词给 5 个余量，词少时不低于 4")
    void paragraphWordCap() {
        assertThat(pipeline.paragraphWordCap(15)).isEqualTo(5);
        assertThat(pipeline.paragraphWordCap(18)).isEqualTo(6);
        assertThat(pipeline.paragraphWordCap(5)).isEqualTo(4);
        assertThat(pipeline.paragraphWordCap(3)).isEqualTo(4);
    }

    @Test
    @DisplayName("maxWordsPerParagraph 取各段命中数的最大值")
    void maxWordsPerParagraphCounts() {
        String passage = "They advocate for change every year.\n\n"
                + "The incentives were arbitrary and the scrutiny was profound.";
        List<GeneratePipeline.TargetWord> targets = List.of(
                new GeneratePipeline.TargetWord("advocate", null, 1L),
                new GeneratePipeline.TargetWord("incentive", null, 2L),
                new GeneratePipeline.TargetWord("arbitrary", null, 3L),
                new GeneratePipeline.TargetWord("scrutiny", null, 4L),
                new GeneratePipeline.TargetWord("profound", null, 5L));

        assertThat(pipeline.maxWordsPerParagraph(passage, targets)).isEqualTo(4);
    }

    @Test
    @DisplayName("词形变化也算命中：advocates / incentives 都归到原词")
    void maxWordsPerParagraphInflections() {
        String passage = "Advocates pushed hard.\n\nNothing here.";
        List<GeneratePipeline.TargetWord> targets =
                List.of(new GeneratePipeline.TargetWord("advocate", null, 1L));

        assertThat(pipeline.maxWordsPerParagraph(passage, targets)).isEqualTo(1);
    }

    @Test
    @DisplayName("空正文或空词表返回 0，不抛异常")
    void maxWordsPerParagraphEmpty() {
        List<GeneratePipeline.TargetWord> targets =
                List.of(new GeneratePipeline.TargetWord("advocate", null, 1L));

        assertThat(pipeline.maxWordsPerParagraph("", targets)).isZero();
        assertThat(pipeline.maxWordsPerParagraph(PASSAGE, List.of())).isZero();
        assertThat(pipeline.maxWordsPerParagraph(null, targets)).isZero();
    }

    @Test
    @DisplayName("诊断能指出最挤的是第几段，以及同段重复的词")
    void diagnoseDensestParagraph() {
        String passage = "An arbitrary claim.\n\n"
                + "Ambiguity plus reluctance.\n\n"
                + "Scrutiny, incentive and a second incentive, plus resilience and consensus.\n\n"
                + "Plausible enough.";
        List<GeneratePipeline.TargetWord> targets = List.of(
                new GeneratePipeline.TargetWord("arbitrary", null, 1L),
                new GeneratePipeline.TargetWord("ambiguity", null, 2L),
                new GeneratePipeline.TargetWord("reluctant", null, 3L),
                new GeneratePipeline.TargetWord("scrutiny", null, 4L),
                new GeneratePipeline.TargetWord("incentive", null, 5L),
                new GeneratePipeline.TargetWord("resilience", null, 6L),
                new GeneratePipeline.TargetWord("consensus", null, 7L),
                new GeneratePipeline.TargetWord("plausible", null, 8L));

        GeneratePipeline.ParaDensity d = pipeline.diagnoseParagraphs(passage, targets);
        assertThat(d.paraIndex()).isEqualTo(3);
        assertThat(d.maxCount()).isEqualTo(4);
        assertThat(d.duplicated()).containsExactly("incentive（第3段）");
    }

    @Test
    @DisplayName("分布均匀且无同段重复时，诊断的 duplicated 为空")
    void diagnoseCleanPassage() {
        String passage = "They advocate loudly.\n\nThe scrutiny was profound.";
        List<GeneratePipeline.TargetWord> targets = List.of(
                new GeneratePipeline.TargetWord("advocate", null, 1L),
                new GeneratePipeline.TargetWord("scrutiny", null, 2L),
                new GeneratePipeline.TargetWord("profound", null, 3L));

        GeneratePipeline.ParaDensity d = pipeline.diagnoseParagraphs(passage, targets);
        assertThat(d.paraIndex()).isEqualTo(2);
        assertThat(d.duplicated()).isEmpty();
        assertThat(d.overused()).isEmpty();
    }

    @Test
    @DisplayName("同一个目标词全文超过 2 次时，诊断能列出它")
    void diagnoseOverusedWord() {
        String passage = "An incentive here.\n\nAnother incentive there.\n\nA third incentive at the end.";
        List<GeneratePipeline.TargetWord> targets = List.of(
                new GeneratePipeline.TargetWord("incentive", null, 1L),
                new GeneratePipeline.TargetWord("scrutiny", null, 2L));

        GeneratePipeline.ParaDensity d = pipeline.diagnoseParagraphs(passage, targets);
        assertThat(d.overused()).containsExactly("incentive×3");
    }
}
