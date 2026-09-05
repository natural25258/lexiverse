package com.lexiverse.controller;

import com.lexiverse.common.ApiResponse;
import com.lexiverse.service.DashboardService;
import com.lexiverse.service.ReviewService;
import com.lexiverse.util.AuthContext;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * 复习反馈（DD-一 2.9 + DD-二 5.2）+ 仪表盘（DD-一 2.10）：
 *   POST /api/review          三档反馈（SM-2 即时落库）
 *   POST /api/review/batch    错题目标词一键复习
 *   GET  /api/review/stats    近 N 天复习趋势
 *   GET  /api/dashboard       仪表盘聚合数据
 */
@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class ReviewController {

    private final ReviewService reviewService;
    private final DashboardService dashboardService;

    @PostMapping("/review")
    public ApiResponse<Map<String, Object>> review(@RequestBody ReviewService.ReviewRequest req) {
        return ApiResponse.ok(reviewService.review(AuthContext.currentUserId(), req));
    }

    @PostMapping("/review/batch")
    public ApiResponse<Map<String, Object>> batch(@RequestBody ReviewService.BatchRequest req) {
        return ApiResponse.ok(reviewService.batch(AuthContext.currentUserId(), req));
    }

    @GetMapping("/review/stats")
    public ApiResponse<List<Map<String, Object>>> stats(@RequestParam(defaultValue = "30") int days) {
        return ApiResponse.ok(reviewService.stats(AuthContext.currentUserId(), days));
    }

    @GetMapping("/dashboard")
    public ApiResponse<Map<String, Object>> dashboard() {
        return ApiResponse.ok(dashboardService.dashboard(AuthContext.currentUserId()));
    }
}
