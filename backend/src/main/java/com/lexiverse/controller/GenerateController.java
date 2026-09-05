package com.lexiverse.controller;

import com.lexiverse.common.ApiResponse;
import com.lexiverse.service.GenerateService;
import com.lexiverse.util.AuthContext;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/**
 * 生成接口（DD-一 2.5）：
 *   POST /api/generate              发起（选词 / 探索二选一）
 *   GET  /api/generate/{id}/status  前端 2s 轮询
 *   GET  /api/generate/tasks        历史任务列表
 */
@RestController
@RequestMapping("/api/generate")
@RequiredArgsConstructor
public class GenerateController {

    private final GenerateService generateService;

    @PostMapping
    public ApiResponse<Map<String, Object>> start(@RequestBody GenerateService.GenRequest req) {
        Long userId = AuthContext.currentUserId();
        return ApiResponse.ok(generateService.start(userId, req));
    }

    @GetMapping("/{id}/status")
    public ApiResponse<Map<String, Object>> status(@PathVariable Long id) {
        Long userId = AuthContext.currentUserId();
        return ApiResponse.ok(generateService.status(userId, id));
    }

    @GetMapping("/tasks")
    public ApiResponse<Map<String, Object>> tasks(@RequestParam(defaultValue = "1") int page,
                                                  @RequestParam(defaultValue = "10") int size) {
        Long userId = AuthContext.currentUserId();
        return ApiResponse.ok(generateService.tasks(userId, page, size));
    }
}
