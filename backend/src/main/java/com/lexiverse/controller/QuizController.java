package com.lexiverse.controller;

import com.lexiverse.common.ApiResponse;
import com.lexiverse.service.QuizService;
import com.lexiverse.util.AuthContext;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * 做题接口（DD-一 2.8）：
 *   POST /api/quiz/attempt             交卷（服务端判分）
 *   GET  /api/quiz/attempts?articleId  历史做题记录
 */
@RestController
@RequestMapping("/api/quiz")
@RequiredArgsConstructor
public class QuizController {

    private final QuizService quizService;

    @PostMapping("/attempt")
    public ApiResponse<Map<String, Object>> submit(@RequestBody QuizService.SubmitRequest req) {
        return ApiResponse.ok(quizService.submit(AuthContext.currentUserId(), req));
    }

    @GetMapping("/attempts")
    public ApiResponse<List<Map<String, Object>>> attempts(@RequestParam Long articleId) {
        return ApiResponse.ok(quizService.attempts(AuthContext.currentUserId(), articleId));
    }
}
