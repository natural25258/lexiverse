package com.lexiverse.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.lexiverse.entity.Article;
import com.lexiverse.entity.ArticleWord;
import com.lexiverse.entity.GenTask;
import com.lexiverse.entity.Question;
import com.lexiverse.mapper.*;
import com.lexiverse.util.Stemmer;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.ThreadLocalRandom;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 生成流水线（DD-三 5）：@Async 直执行 + 线程池限流（第三批复盘定稿口径）。
 *
 * B1：LLM 全局 120s 超时；JSON 失败/硬校验失败自动重试（max-retry 次），仍失败任务 FAILED
 * B2：article + article_word + question + markSuccess 同一事务（TransactionTemplate）
 * B6：@Async 方法显式传 userId，不触碰 AuthContext
 * G4：LLM 连续失败（最终 FAILED）退款；参数错误在扣额度前已拦截，不涉及退款
 * P-Q2：命中 <0.8 软校验——重试一次仍低则照常发布，hit_ratio 落库
 * Q4：LLM 只输出纯文章，[[word]] 标记由后端注入
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class GeneratePipeline {

    private final GenTaskMapper genTaskMapper;
    private final WordMapper wordMapper;
    private final UserMapper userMapper;
    private final ArticleMapper articleMapper;
    private final ArticleWordMapper articleWordMapper;
    private final QuestionMapper questionMapper;
    private final PromptTemplateMapper promptTemplateMapper;
    private final LlmService llmService;
    private final TransactionTemplate transactionTemplate;
    private final ObjectMapper objectMapper = new ObjectMapper();

    @Value("${lexiverse.generate.max-retry:2}")
    private int maxRetry;
    @Value("${lexiverse.generate.min-hit-ratio:0.8}")
    private double minHitRatio;
    @Value("${lexiverse.generate.article-length:350}")
    private int articleLength;
    @Value("${lexiverse.generate.quiz-count:5}")
    private int quizCount;
    @Value("${lexiverse.generate.target-quiz-count:3}")
    private int targetQuizCount;

    private static final String SYSTEM_PROMPT =
            "你是一位资深英语考试命题专家。严格遵循用户指令，只输出合法 JSON，不加任何解释文字。";

    /** DB 模板缺失时的兜底（article_quiz_v2 全文） */
    private static final String FALLBACK_TEMPLATE = """
            你是一位资深英语考试命题专家，曾参与{difficulty}考试的阅读理解命题。
            请根据目标词汇创作一篇文章并命题。

            【文章要求】
            1. 主题自选（科技/社会/教育/环境/文化等），风格模仿{difficulty}真题阅读文章：
               - CET4/CET6：说明文或议论文，句式有一定复杂度，含从句嵌套
               - KAOYAN：论证严谨，句长明显更长，可含抽象概念
               - TOEFL：学术性说明文，逻辑连接词丰富
            2. 必须包含全部目标词汇，允许时态/复数等常规词形变化（词根可辨认），禁止堆砌：
               {words}
            3. 难度 {difficulty}，正文约 {length} 词，每个目标词出现 1~2 次
            4. 目标词出现的句子，句式应有一定复杂度（从句/被动/插入语），模拟真题语境

            【命题要求（核心：真题式干扰项设计）】
            5. 出 {quizCount} 道四选一单选题，其中至少 {targetQuizCount} 道考察目标词
            6. 正确选项与原文表述必须构成【同义改写关系】：意思相同但用词/句式不同，
               禁止直接抄原文原句作为正确选项
            7. 干扰项设计规范：
               - 至少 1 个干扰项使用【原词复现】陷阱：包含原文词眼但语义错误或偷换概念
               - 至少 1 个干扰项为【过度推断】：超出原文信息范围
               - 干扰项之间不可互相矛盾到一眼排除
            8. 每题标注 evidence：从正文逐字摘录能支撑答案的句子
            9. 每题标注 relatedWords：该题考察的目标词（数组，可为空）

            【输出（严格 JSON，不加任何多余文本）】
            {"title":"文章标题",
             "passage":"正文",
             "questions":[
               {"stem":"题干",
                "options":[{"key":"A","text":"..."},{"key":"B","text":"..."},
                           {"key":"C","text":"..."},{"key":"D","text":"..."}],
                "answer":"B",
                "evidence":"原文定位句（逐字）",
                "relatedWords":["resilience"],
                "explanation":"解析：说明正确项如何同义改写原文、各干扰项错在哪"}]}

            【自查后再输出】目标词全部出现；evidence 逐字来自正文；正确项非原文原句；
            JSON 合法且 answer 与 options 匹配。""";

    /** 目标词（选词模式 wordId 非空；探索模式 wordId=null 不进生词本） */
    public record TargetWord(String text, String definition, Long wordId) {}

    /**
     * 中文对照要求：追加在模板之后，因此不依赖数据库里的 Prompt 模板内容。
     * 模型若忽略此要求，解析阶段只会丢弃译文，不影响文章与题目。
     */
    private static final String TRANSLATION_RULE = """

            【附加要求：中文对照】
            在同一个 JSON 中额外输出 "translations" 字段：按 passage 的段落顺序（以空行分段），
            逐段给出通顺自然的中文翻译，数量必须与正文段落数完全一致，不要合并或拆分段落。
            示例："translations":["第一段译文","第二段译文"]
            """;

    /** 流水线输出（已通过硬校验与命中校验） */
    static class ParsedArticle {
        String title;
        String passage;
        List<Question> questions = new ArrayList<>();
        List<ArticleWord> articleWords = new ArrayList<>();
        double hitRatio;
        Integer promptTokens;
        Integer completionTokens;
        /** 中文对照 JSON 数组；null 表示未产出或与段落数不符 */
        String translationsJson;
    }

    @Async("generateExecutor")
    public void runAsync(Long taskId, Long userId, List<TargetWord> targets, String difficulty) {
        GenTask task = genTaskMapper.selectById(taskId);
        // 防护：任务可能已被孤儿回收器置为 FAILED（G5），不再执行
        if (task == null || (task.getStatus() != 0 && task.getStatus() != 1)) {
            log.warn("task {} skipped, current status={}", taskId, task == null ? "null" : task.getStatus());
            return;
        }
        genTaskMapper.updateProgress(taskId, 1, 0);   // RUNNING

        Long templateId = null;
        String lastError = "LLM 连续失败";
        try {
            // ---- 1. 取模板并渲染（DB 优先，缺失用内置兜底） ----
            var tpl = promptTemplateMapper.selectActive("ARTICLE_QUIZ");
            String template = FALLBACK_TEMPLATE;
            if (tpl != null && tpl.getContent() != null && tpl.getContent().contains("{words}")) {
                template = tpl.getContent();
                templateId = tpl.getId();
            }
            if (templateId != null) {
                genTaskMapper.updateTemplate(taskId, templateId);
            }
            String wordsBlock = renderWords(targets);
            String basePrompt = template
                    .replace("{difficulty}", difficulty)
                    .replace("{words}", wordsBlock)
                    .replace("{length}", String.valueOf(articleLength))
                    .replace("{quizCount}", String.valueOf(quizCount))
                    .replace("{targetQuizCount}", String.valueOf(targetQuizCount))
                    + TRANSLATION_RULE;

            // ---- 2. 调用循环（1 + maxRetry 次，DD-三 5.3） ----
            String userPrompt = basePrompt;
            ParsedArticle best = null;
            for (int attempt = 1; attempt <= 1 + maxRetry; attempt++) {
                LlmService.LlmResult r;
                try {
                    r = llmService.chat(SYSTEM_PROMPT, userPrompt, attempt == 1 ? 0.8 : 0.5);
                } catch (Exception e) {
                    lastError = "LLM 调用失败：" + e.getMessage();
                    log.warn("task {} llm attempt {} error: {}", taskId, attempt, e.getMessage());
                    continue;
                }
                ParsedArticle p = parseAndValidate(r.content, targets);
                if (p == null) {
                    lastError = "LLM 输出未通过 JSON 解析或硬校验";
                    userPrompt = basePrompt + "\n\n【重要】上一次输出不是合法 JSON 或未通过校验（evidence 须逐字来自正文、"
                            + "options 恰好 4 项、answer 与 options 匹配）。请只输出合法 JSON，不要任何解释文字或代码围栏。";
                    continue;
                }
                p.promptTokens = r.promptTokens;
                p.completionTokens = r.completionTokens;
                if (p.hitRatio >= minHitRatio) {
                    best = p;
                    break;                                  // 达标即用
                }
                if (best == null || p.hitRatio > best.hitRatio) {
                    best = p;
                }
                // 命中不足（软校验 P-Q2）：缺失词加粗强调后重试
                List<String> missed = missedWords(p);
                if (!missed.isEmpty()) {
                    userPrompt = basePrompt + "\n\n【重要】以下词本轮缺失，务必全部编入文章正文（允许常规词形变化）：\n"
                            + String.join(", ", missed);
                }
            }

            if (best == null) {
                fail(taskId, userId, lastError);
                return;
            }
            publish(taskId, userId, best, targets, difficulty);
        } catch (Exception e) {
            log.error("task {} pipeline crashed", taskId, e);
            fail(taskId, userId, "流水线异常：" + e.getMessage());
        }
    }

    // ---------- 渲染 ----------

    String renderWords(List<TargetWord> targets) {
        StringBuilder sb = new StringBuilder();
        for (TargetWord t : targets) {
            sb.append("- ").append(t.text());
            if (t.definition() != null && !t.definition().isBlank()) {
                sb.append("（").append(t.definition()).append("）");
            }
            sb.append("\n");
        }
        return sb.toString().stripTrailing();
    }

    // ---------- 解析与硬校验（DD-三 5.5，不信 LLM 自觉） ----------

    private static final Pattern THINK = Pattern.compile("<think>.*?</think>", Pattern.DOTALL);
    private static final Pattern TOKEN = Pattern.compile("[A-Za-z]+");

    ParsedArticle parseAndValidate(String raw, List<TargetWord> targets) {
        try {
            String s = raw == null ? "" : raw;
            s = THINK.matcher(s).replaceAll("");                    // 剥 <think>
            s = s.replace("```json", "").replace("```", "");        // 剥代码围栏
            int l = s.indexOf('{'), r = s.lastIndexOf('}');
            if (l < 0 || r <= l) return null;
            JsonNode root = objectMapper.readTree(s.substring(l, r + 1));

            ParsedArticle p = new ParsedArticle();
            p.title = root.path("title").asText("");
            p.passage = root.path("passage").asText("");
            if (p.title.isBlank() || p.passage.isBlank()) return null;

            JsonNode qs = root.path("questions");
            if (!qs.isArray() || qs.size() != quizCount) return null;
            Set<String> keys = new HashSet<>();
            for (JsonNode q : qs) {
                String stem = q.path("stem").asText("");
                String answer = q.path("answer").asText("").trim().toUpperCase();
                if (stem.isBlank() || answer.isBlank()) return null;
                JsonNode opts = q.path("options");
                if (!opts.isArray() || opts.size() != 4) return null;
                Set<String> optKeys = new HashSet<>();
                for (JsonNode o : opts) {
                    String k = o.path("key").asText("");
                    if (k.isBlank() || !optKeys.add(k)) return null; // key 唯一
                    if (o.path("text").asText("").isBlank()) return null;
                }
                if (!optKeys.contains(answer)) return null;         // answer ∈ options
                String evidence = q.path("evidence").asText("").trim();
                if (evidence.isEmpty() || !p.passage.contains(evidence)) return null; // 逐字校验
                if (evidence.length() > 500) evidence = evidence.substring(0, 500);

                Question qe = new Question();
                qe.setStem(stem.length() > 2000 ? stem.substring(0, 2000) : stem);
                qe.setOptions(opts.toString());
                qe.setAnswer(answer);
                qe.setEvidence(evidence);
                JsonNode rw = q.path("relatedWords");
                List<String> rwList = new ArrayList<>();
                if (rw.isArray()) rw.forEach(n -> rwList.add(n.asText()));
                qe.setRelatedWords(String.join(",", rwList));
                String exp = q.path("explanation").asText("");
                qe.setExplanation(exp.length() > 2000 ? exp.substring(0, 2000) : exp);
                p.questions.add(qe);
            }

            // 命中校验 + [[标记]]注入（Q4）
            // 正确答案分布均衡化（模型倾向把答案放 A/B）
            rebalanceAnswers(p.questions);

            int hitCount = 0;
            for (TargetWord t : targets) {
                List<String> occ = Stemmer.findOccurrences(p.passage, t.text());
                boolean hit = !occ.isEmpty();
                if (hit) hitCount++;
                ArticleWord aw = new ArticleWord();
                aw.setWordId(t.wordId());
                aw.setWordText(t.text());
                aw.setHit(hit ? 1 : 0);
                aw.setOccurrences(occ.size());
                if (hit) {
                    aw.setContextSentence(firstSentenceOf(p.passage, occ.get(0)));
                }
                p.articleWords.add(aw);
            }
            p.hitRatio = targets.isEmpty() ? 0 : (double) hitCount / targets.size();

            // 中文对照：段落数一致才采纳，否则丢弃（不影响文章与题目）
            p.translationsJson = parseTranslations(root, p.passage);

            p.passage = injectMarks(p.passage, targets);
            return p;
        } catch (Exception e) {
            log.warn("parse LLM output failed: {}", e.getMessage());
            return null;
        }
    }

    /**
     * 均衡正确答案的选项分布。
     *
     * <p>模型有强烈的“正确答案放前面”倾向，实测 A/B 占比远高于 25%，
     * 与真实考试不符。这里按 A,B,C,D 循环生成目标位置再整体打乱，
     * 保证同一篇文章内四个选项作为答案的次数相差不超过 1 次。
     *
     * <p>重排选项的同时，需要把解析文本里引用的选项字母一起重映射，
     * 否则“C 是原文同义改写”会和新的选项字母对不上。
     */
    void rebalanceAnswers(List<Question> questions) {
        if (questions == null || questions.isEmpty()) return;
        final List<String> KEYS = List.of("A", "B", "C", "D");

        List<Integer> targets = new ArrayList<>();
        for (int i = 0; i < questions.size(); i++) targets.add(i % 4);
        Collections.shuffle(targets, ThreadLocalRandom.current());

        for (int i = 0; i < questions.size(); i++) {
            Question q = questions.get(i);
            try {
                JsonNode arr = objectMapper.readTree(q.getOptions());
                if (arr == null || arr.size() != 4) continue;

                String correctKey = q.getAnswer();
                String correctText = null;
                List<String[]> others = new ArrayList<>();
                for (JsonNode o : arr) {
                    String k = o.path("key").asText();
                    String t = o.path("text").asText();
                    if (k.equals(correctKey)) correctText = t;
                    else others.add(new String[]{k, t});
                }
                if (correctText == null) continue;

                int targetPos = targets.get(i);
                List<String[]> ordered = new ArrayList<>(others);
                ordered.add(targetPos, new String[]{correctKey, correctText});

                Map<String, String> remap = new LinkedHashMap<>();
                ArrayNode out = objectMapper.createArrayNode();
                for (int k = 0; k < ordered.size(); k++) {
                    String newKey = KEYS.get(k);
                    remap.put(ordered.get(k)[0], newKey);
                    ObjectNode node = out.addObject();
                    node.put("key", newKey);
                    node.put("text", ordered.get(k)[1]);
                }

                q.setOptions(out.toString());
                q.setAnswer(KEYS.get(targetPos));

                String ex = q.getExplanation();
                if (ex != null && !ex.isBlank()) {
                    q.setExplanation(remapLetters(ex, remap));
                }
            } catch (Exception e) {
                // 单题重排失败不影响整篇：保留原顺序即可
                log.warn("rebalance question {} failed: {}", i, e.getMessage());
            }
        }
    }

    /** 把解析里引用的旧选项字母替换为新字母（只匹配独立的大写字母） */
    private String remapLetters(String text, Map<String, String> remap) {
        String s = text;
        for (Map.Entry<String, String> e : remap.entrySet()) {
            s = s.replaceAll("(^|[^A-Za-z])" + e.getKey() + "(?=[^A-Za-z]|$)",
                    "$1{{" + e.getValue() + "}}");
        }
        return s.replace("{{", "").replace("}}", "");
    }

    /** 段落数：以空行分段 */
    private int paragraphCount(String passage) {
        if (passage == null || passage.isBlank()) return 0;
        return passage.trim().split("\\n\\s*\\n").length;
    }

    /**
     * 解析译文。任何异常、空值、数量不一致都返回 null —— 译文是增强项，
     * 不能因为它让整篇文章作废。
     */
    private String parseTranslations(JsonNode root, String passage) {
        try {
            JsonNode arr = root.path("translations");
            if (!arr.isArray() || arr.isEmpty()) return null;

            int expected = paragraphCount(passage);
            if (arr.size() != expected) {
                log.warn("translations count mismatch: got {}, expected {}", arr.size(), expected);
                return null;
            }

            List<String> zh = new ArrayList<>();
            for (JsonNode n : arr) {
                String s = n.asText("").trim();
                if (s.isEmpty()) return null;
                zh.add(s);
            }
            return objectMapper.writeValueAsString(zh);
        } catch (Exception e) {
            log.warn("parse translations failed: {}", e.getMessage());
            return null;
        }
    }

    List<String> missedWords(ParsedArticle p) {
        List<String> missed = new ArrayList<>();
        for (ArticleWord aw : p.articleWords) {
            if (aw.getHit() == 0) missed.add(aw.getWordText());
        }
        return missed;
    }

    /** [[标记]]后端注入（Q4）：把实际出现（含词形变化）的目标词形包上 [[词形]] */
    String injectMarks(String passage, List<TargetWord> targets) {
        Matcher m = TOKEN.matcher(passage);
        StringBuilder sb = new StringBuilder();
        while (m.find()) {
            String token = m.group();
            boolean marked = false;
            for (TargetWord t : targets) {
                if (Stemmer.matches(t.text(), token)) {
                    m.appendReplacement(sb, "[[" + Matcher.quoteReplacement(token) + "]]");
                    marked = true;
                    break;
                }
            }
            if (!marked) {
                m.appendReplacement(sb, Matcher.quoteReplacement(token));
            }
        }
        m.appendTail(sb);
        return sb.toString();
    }

    /** 首个命中词所在句（截 500 字，N1 之外的长度保护） */
    String firstSentenceOf(String passage, String token) {
        for (String sent : passage.split("(?<=[.!?])\\s+")) {
            for (String w : sent.split("[^A-Za-z]+")) {
                if (Stemmer.matches(token, w)) {
                    return sent.length() > 500 ? sent.substring(0, 500) : sent;
                }
            }
        }
        return null;
    }

    // ---------- 落库 / 失败 ----------

    private void publish(Long taskId, Long userId, ParsedArticle p,
                         List<TargetWord> targets, String difficulty) {
        transactionTemplate.executeWithoutResult(tx -> {
            Article a = new Article();
            a.setUserId(userId);
            a.setTitle(p.title.length() > 200 ? p.title.substring(0, 200) : p.title);
            a.setContent(p.passage);
            a.setTranslation(p.translationsJson);
            Matcher wc = TOKEN.matcher(p.passage);
            int wordCount = 0;
            while (wc.find()) wordCount++;
            a.setWordCount(wordCount);
            a.setDifficulty(difficulty);
            a.setQuestionCount(p.questions.size());
            // 选词模式全部带 wordId；探索模式全 null（随机词不进生词本）
            boolean explore = targets.stream().allMatch(t -> t.wordId() == null);
            a.setSource(explore ? "EXPLORE" : "WORDLIST");
            a.setStatus(1);
            articleMapper.insert(a);

            for (int i = 0; i < p.questions.size(); i++) {
                p.questions.get(i).setArticleId(a.getId());
                p.questions.get(i).setSeq(i + 1);
            }
            questionMapper.batchInsert(p.questions);
            for (ArticleWord aw : p.articleWords) {
                aw.setArticleId(a.getId());
            }
            articleWordMapper.batchInsert(p.articleWords);
            genTaskMapper.markSuccess(taskId, p.hitRatio, a.getId(), p.promptTokens, p.completionTokens);
        });
        log.info("task {} published: articleId={}, hitRatio={}", taskId,
                genTaskMapper.selectById(taskId).getArticleId(), p.hitRatio);
    }

/** G4：LLM 连续失败 → FAILED + 退款 */
    private void fail(Long taskId, Long userId, String reason) {
        String msg = reason != null && reason.length() > 500 ? reason.substring(0, 500) : reason;
        genTaskMapper.markFailed(taskId, msg);
        userMapper.refundQuota(userId, LocalDate.now());
        log.warn("task {} failed: {}", taskId, msg);
    }
}
