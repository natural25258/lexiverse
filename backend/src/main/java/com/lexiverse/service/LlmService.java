package com.lexiverse.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;

/**
 * DeepSeek LLM 调用封装（OpenAI 兼容协议，原生 HttpClient，不引重 SDK）。
 */
@Slf4j
@Service
public class LlmService {

    public static class LlmResult {
        public String content;
        public Integer promptTokens;
        public Integer completionTokens;
    }

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Value("${lexiverse.llm.base-url}")
    private String baseUrl;
    @Value("${lexiverse.llm.model}")
    private String model;
    @Value("${lexiverse.llm.api-key}")
    private String apiKey;
    @Value("${lexiverse.llm.timeout-seconds:120}")
    private int timeoutSeconds;

    private volatile HttpClient httpClient;

    private HttpClient client() {
        if (httpClient == null) {
            synchronized (this) {
                if (httpClient == null) {
                    httpClient = HttpClient.newBuilder()
                            .connectTimeout(Duration.ofSeconds(15))
                            .build();
                }
            }
        }
        return httpClient;
    }

    public LlmResult chat(String systemPrompt, String userPrompt) throws Exception {
        return chat(systemPrompt, userPrompt, 0.8);
    }

    /** temperature 可调：生成首跑 0.8，重试降到 0.5（DD-三 5.3） */
    public LlmResult chat(String systemPrompt, String userPrompt, double temperature) throws Exception {
        String body = objectMapper.writeValueAsString(new java.util.LinkedHashMap<>() {{
            put("model", model);
            put("temperature", temperature);
            put("messages", List.of(
                    java.util.Map.of("role", "system", "content", systemPrompt),
                    java.util.Map.of("role", "user", "content", userPrompt)
            ));
        }});

        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(baseUrl + "/chat/completions"))
                .timeout(Duration.ofSeconds(timeoutSeconds))
                .header("Content-Type", "application/json")
                .header("Authorization", "Bearer " + apiKey)
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build();

        HttpResponse<String> resp = client().send(request, HttpResponse.BodyHandlers.ofString());
        if (resp.statusCode() != 200) {
            throw new RuntimeException("LLM API error " + resp.statusCode() + ": "
                    + resp.body().substring(0, Math.min(300, resp.body().length())));
        }
        JsonNode root = objectMapper.readTree(resp.body());
        LlmResult r = new LlmResult();
        r.content = root.path("choices").path(0).path("message").path("content").asText();
        JsonNode usage = root.path("usage");
        r.promptTokens = usage.path("prompt_tokens").asInt();
        r.completionTokens = usage.path("completion_tokens").asInt();
        return r;
    }
}
