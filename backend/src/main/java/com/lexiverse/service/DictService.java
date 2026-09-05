package com.lexiverse.service;

import com.lexiverse.common.BizException;
import com.lexiverse.common.ErrorCode;
import com.lexiverse.entity.DictCache;
import com.lexiverse.mapper.DictCacheMapper;
import com.lexiverse.mapper.SyllabusWordMapper;
import com.lexiverse.mapper.WordMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 词典查询：三层释义策略（DD-三 4）+ 并发写保护（W3）+ 用户级限流。
 * 层次：dict_cache → 内置词库释义 → LLM 生成（写缓存）。
 * 英文释义：免费词典 API（3s 超时降级，P-Q3）。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class DictService {

    private final DictCacheMapper dictCacheMapper;
    private final SyllabusWordMapper syllabusWordMapper;
    private final WordMapper wordMapper;
    private final LlmService llmService;

    @Value("${lexiverse.dict.en-api-base:https://api.dictionaryapi.dev/api/v2/entries/en}")
    private String enApiBase;

    /** 查词限流：每用户每分钟次数 */
    @Value("${lexiverse.dict.rate-per-minute:60}")
    private int ratePerMinute;

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(2)).build();
    /** 单词级进行中请求合并（W3）：词 -> 共享 Future */
    private final ConcurrentHashMap<String, CompletableFuture<DictEntry>> inFlight = new ConcurrentHashMap<>();
    /** 用户级限流计数（简化实现，分钟窗口） */
    private final ConcurrentHashMap<Long, WindowCounter> rateWindow = new ConcurrentHashMap<>();

    public static class DictEntry {
        public String en;
        public String cn;
        public String cnSource;   // syllabus / llm / cache
    }

    public Map<String, Object> lookup(Long userId, String rawWord) {
        String word = rawWord == null ? "" : rawWord.trim().toLowerCase();
        if (word.isEmpty() || !word.matches("[a-zA-Z'-]+")) {
            throw new BizException(ErrorCode.BAD_PARAM, "单词格式不合法");
        }
        checkRate(userId);

        DictEntry entry = inFlight
                .computeIfAbsent(word, this::fetchEntry)
                .handle((e, ex) -> {
                    if (ex != null) {
                        log.warn("dict lookup failed for {}: {}", word, ex.getMessage());
                        return new DictEntry();  // 降级：返回空释义而非报错
                    }
                    return e;
                })
                .join();
        inFlight.remove(word);

        boolean inWordbook = wordMapper.selectByUserAndText(userId, word) != null;
        return Map.of("word", word,
                "en", entry.en == null ? "" : entry.en,
                "cn", entry.cn == null ? "" : entry.cn,
                "inWordbook", inWordbook);
    }

    /** 三层释义 + 英文API 并发执行 */
    private CompletableFuture<DictEntry> fetchEntry(String word) {
        return CompletableFuture.supplyAsync(() -> {
            DictEntry entry = new DictEntry();
            // 第一层：缓存
            DictCache cached = dictCacheMapper.selectByWord(word);
            if (cached != null) {
                entry.en = cached.getEnDefinition();
                entry.cn = cached.getCnDefinition();
                entry.cnSource = "cache";
            }
            // 第二层+英文并发：词库中文 & 免费API英文
            CompletableFuture<String> cnFuture = CompletableFuture.supplyAsync(() -> {
                if (entry.cn == null || entry.cn.isBlank()) {
                    return syllabusWordMapper.selectBuiltinDefinition(word);
                }
                return entry.cn;
            });
            CompletableFuture<String> enFuture = entry.en == null || entry.en.isBlank()
                    ? CompletableFuture.supplyAsync(() -> fetchEnDefinition(word))
                    : CompletableFuture.completedFuture(entry.en);

            String cn = cnFuture.join();
            String en = enFuture.join();
            entry.en = en;

            // 第三层：LLM 生成中文并写缓存
            if (cn == null || cn.isBlank()) {
                cn = generateCnByLlm(word);
                if (cn != null) {
                    saveCache(word, en, cn, "llm");
                }
            } else if (cached == null) {
                // 词库释义但无缓存行：写缓存
                saveCache(word, en, cn, "syllabus");
            }
            entry.cn = cn;
            return entry;
        });
    }

    /** 免费词典 API（3s 超时，失败返回 null 降级） */
    private String fetchEnDefinition(String word) {
        try {
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(enApiBase + "/" + URLEncoder.encode(word,
                            java.nio.charset.StandardCharsets.UTF_8)))
                    .timeout(Duration.ofSeconds(3))    // P-Q3
                    .GET().build();
            HttpResponse<String> resp = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() != 200) return null;
            var root = new com.fasterxml.jackson.databind.ObjectMapper().readTree(resp.body());
            // 取第一个释义的第一条英文定义
            String def = root.path(0).path("meanings").path(0).path("definitions")
                    .path(0).path("definition").asText(null);
            return def != null && def.length() > 1000 ? def.substring(0, 1000) : def;
        } catch (Exception e) {
            return null;  // 超时/网络异常：降级，只影响英文释义
        }
    }

    private String generateCnByLlm(String word) {
        try {
            LlmService.LlmResult result = llmService.chat(
                    "你是双语词典。",
                    "用不超过80字解释英语单词 " + word + " 的中文释义，格式：词性. 释义。只输出释义本身。");
            String content = result.content == null ? null : result.content.trim();
            return content != null && content.length() > 500 ? content.substring(0, 500) : content;
        } catch (Exception e) {
            log.warn("LLM cn definition failed for {}: {}", word, e.getMessage());
            return null;
        }
    }

    private void saveCache(String word, String en, String cn, String source) {
        try {
            DictCache cache = new DictCache();
            cache.setWordText(word);
            cache.setEnDefinition(en);
            cache.setCnDefinition(cn);
            cache.setSource(source);
            dictCacheMapper.insertIgnore(cache);   // W3 并发写去重
        } catch (Exception e) {
            log.warn("dict cache save failed: {}", e.getMessage());
        }
    }

    private void checkRate(Long userId) {
        long now = System.currentTimeMillis();
        WindowCounter counter = rateWindow.computeIfAbsent(userId, k -> new WindowCounter());
        synchronized (counter) {
            if (now - counter.windowStart > 60_000) {
                counter.windowStart = now;
                counter.count = 0;
            }
            if (++counter.count > ratePerMinute) {
                throw new BizException(ErrorCode.TOO_FREQUENT, "查询过于频繁，请稍后再试");
            }
        }
        if (rateWindow.size() > 10_000) rateWindow.clear();  // 防内存增长
    }

    private static class WindowCounter {
        long windowStart = System.currentTimeMillis();
        int count = 0;
    }
}
