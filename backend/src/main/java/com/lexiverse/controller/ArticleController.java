package com.lexiverse.controller;

import com.lexiverse.common.ApiResponse;
import com.lexiverse.service.ArticleService;
import com.lexiverse.util.AuthContext;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * 阅读接口（DD-一 2.7）：
 *   GET    /api/articles           分页列表
 *   GET    /api/articles/recent    近 5 篇（首页卡片）
 *   GET    /api/articles/{id}      详情（mode=PRACTICE 或有交卷记录才返回答案）
 *   DELETE /api/articles/{id}      软删除
 */
@RestController
@RequestMapping("/api/articles")
@RequiredArgsConstructor
public class ArticleController {

    private final ArticleService articleService;

    @GetMapping
    public ApiResponse<Map<String, Object>> list(@RequestParam(defaultValue = "1") int page,
                                                 @RequestParam(defaultValue = "10") int size) {
        return ApiResponse.ok(articleService.list(AuthContext.currentUserId(), page, size));
    }

    @GetMapping("/recent")
    public ApiResponse<List<Map<String, Object>>> recent(@RequestParam(defaultValue = "5") int limit) {
        return ApiResponse.ok(articleService.recent(AuthContext.currentUserId(), limit));
    }

    @GetMapping("/{id}")
    public ApiResponse<Map<String, Object>> detail(@PathVariable Long id,
                                                   @RequestParam(required = false) String mode) {
        return ApiResponse.ok(articleService.detail(AuthContext.currentUserId(), id, mode));
    }

    @DeleteMapping("/{id}")
    public ApiResponse<Map<String, Object>> delete(@PathVariable Long id) {
        return ApiResponse.ok(articleService.delete(AuthContext.currentUserId(), id));
    }
}
