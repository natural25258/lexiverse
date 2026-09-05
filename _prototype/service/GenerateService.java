package com.lexiverse.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.lexiverse.entity.Article;
import com.lexiverse.entity.GenTask;
import com.lexiverse.entity.Word;
import com.lexiverse.mapper.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 文章生成流水线：
 * PENDING -> RUNNING -> [LLM生成 -> 目标词命中校验 -> (不足则重试)] -> SUCCESS / FAILED
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class GenerateService {

    private final GenTaskMapper genTaskMapper;
    private final ArticleMapper articleMapper;
    private final ArticleWordMapper articleWordMapper;
    private final WordMapper wordMapper;
    private final LlmService llmService;
    private final ObjectMapper objectMapper = new ObjectMapper();

    /** MVP 单用户 */
    private static final Long USER_ID = 1L;

    @Value("${lexiverse.generate.max-retry:2}")
    private int maxRetry;
    @Value("${lexiverse.generate.min-hit-ratio:0.8}")
    private double minHitRatio;
    @Value("${lexiverse.generate.article-length:350}")
    private int articleLength;

    private static final Pattern WORD_BOUNDARY = Pattern.compile(
            "[a-zA-Z]+(['-][a-zA-Z]+)?", Pattern.CASE_INSENSITIVE);

    /** 简易词干：复数/时态还原，用于命中判断 */
    private static String stem(String token) {
        String t = token.toLowerCase();
        if (t.length() > 4 && t.endsWith("ies")) return t.substring(0, t.length() - 3) + "y";
        if (t.length() > 3 && (t.endsWith("es") && !t.endsWith("ses"))) return t.substring(0, t.length() - 2);
        if (t.length() > 3 && t.endsWith("s") && !t.endsWith("ss")) return t.substring(0, t.length() - 1);
        if (t.length() > 4 && t.endsWith("ing")) return t.substring(0, t.length() - 3);
        if (t.length() > 4 && t.endsWith("ed")) return t.substring(0, t.length() - 2);
        return t;
    }

    @Async("generateExecutor")
    public void executeTask(Long taskId) {
        GenTask task = genTaskMapper.selectById(taskId);
        if (task == null) return;
        genTaskMapper.updateProgress(taskId, 1, task.getRetryCount());
        try {
            List<Long> ids = Arrays.stream(objectMapper.readValue(task.getWordIds(), Long[].class)).toList();
            List<Word> words = wordMapper.selectByIds(ids);
            if (words.isEmpty()) {
                genTaskMapper.markFailed(taskId, "no valid words");
                return;
            }
            // 待复习词优先排在 prompt 前部，提升复习价值
            words.sort(Comparator.comparing(w -> w.getNextReviewDate() == null
                    ? LocalDate.MAX : w.getNextReviewDate()));

            String prompt = buildPrompt(words, "CET6");
            String title = null, content = null;
            int promptTokens = 0, completionTokens = 0;
            Map<Long, Boolean> hitMap = null;
            double hitRatio = 0;

            for (int attempt = 0; attempt <= maxRetry; attempt++) {
                genTaskMapper.updateProgress(taskId, 1, attempt);
                LlmService.LlmResult result = llmService.chat(
                        "You are a professional English education content writer.",
                        prompt);
                promptTokens = result.promptTokens;
                completionTokens = result.completionTokens;

                String[] parsed = parseArticle(result.content);
                title = parsed[0];
                content = parsed[1];

                hitMap = checkHits(content, words);
                hitRatio = hitMap.values().stream().filter(b -> b).count() * 1.0 / words.size();
                if (hitRatio >= minHitRatio) break;
                log.info("task {} attempt {} hit ratio {} below {}, retrying",
                        taskId, attempt, hitRatio, minHitRatio);
            }

            // 无论命中率是否达标，尽力保存产物（前端会显示未命中词）
            Article article = new Article();
            article.setUserId(USER_ID);
            article.setTitle(title);
            article.setContent(content);
            article.setWordCount(content.split("\\s+").length);
            article.setDifficulty("CET6");
            articleMapper.insert(article);

            for (Word w : words) {
                boolean hit = hitMap.getOrDefault(w.getId(), false);
                int occurrences = countOccurrences(content, w.getText());
                String context = firstContext(content, w.getText());
                articleWordMapper.insert(article.getId(), w.getId(), hit ? 1 : 0, occurrences, context);
            }

            genTaskMapper.markSuccess(taskId, hitRatio, article.getId(), promptTokens, completionTokens);
            log.info("task {} finished, hit ratio {}", taskId, hitRatio);

        } catch (Exception e) {
            log.error("task {} failed", taskId, e);
            genTaskMapper.markFailed(taskId, String.valueOf(e.getMessage()).substring(0,
                    Math.min(490, String.valueOf(e.getMessage()).length())));
        }
    }

    private String buildPrompt(List<Word> words, String difficulty) {
        StringBuilder sb = new StringBuilder();
        for (Word w : words) {
            sb.append(w.getText());
            if (w.getDefinition() != null && !w.getDefinition().isBlank()) {
                sb.append(" (").append(w.getDefinition()).append(")");
            }
            sb.append("\n");
        }
        return """
                你是一位英语教育内容创作者。请根据要求撰写一篇英语短文：
                1. 主题自选，但必须自然、连贯、有信息量，像一篇真实杂志文章
                2. 必须包含以下全部目标词汇，且每个词以原形出现（允许常规词形变化如时态、复数，但词根必须可辨认）：
                %s
                3. 难度水平：CET6
                4. 词数约 350 词
                5. 每个目标词尽量出现 1~2 次，不要堆砌
                6. 输出格式：第一行文章标题（不加任何前缀），随后空一行，正文分段落输出

                完成后自查：逐一确认每个目标词都已出现，若有遗漏请修改后再输出。""".formatted(sb.toString());
    }

    /** 解析模型输出：第一行标题，其余为正文 */
    private String[] parseArticle(String raw) {
        String trimmed = raw.replaceAll("(?s)^<think>.*?</think>", "").trim();
        String[] lines = trimmed.split("\n", 2);
        String title = lines[0].replaceAll("^#+\\s*", "").replace("**", "").trim();
        String content = lines.length > 1 ? lines[1].trim() : trimmed;
        return new String[]{title, content};
    }

    /** 逐词校验命中（词干匹配，允许词形变化） */
    private Map<Long, Boolean> checkHits(String content, List<Word> words) {
        Set<String> stems = new HashSet<>();
        Matcher m = WORD_BOUNDARY.matcher(content);
        while (m.find()) {
            stems.add(stem(m.group()));
        }
        Map<Long, Boolean> result = new HashMap<>();
        for (Word w : words) {
            result.put(w.getId(), stems.contains(stem(w.getText())));
        }
        return result;
    }

    private int countOccurrences(String content, String word) {
        Matcher m = Pattern.compile("\\b" + Pattern.quote(word) + "\\w*\\b",
                Pattern.CASE_INSENSITIVE).matcher(content);
        int count = 0;
        while (m.find()) count++;
        return count;
    }

    private String firstContext(String content, String word) {
        Matcher m = Pattern.compile("[^.!?]*\\b" + Pattern.quote(word) + "\\w*\\b[^.!?]*[.!?]",
                Pattern.CASE_INSENSITIVE).matcher(content);
        String sentence = m.find() ? m.group().trim() : null;
        if (sentence != null && sentence.length() > 480) sentence = sentence.substring(0, 480);
        return sentence;
    }
}
