package com.lexiverse.controller;

import com.lexiverse.common.ApiResponse;
import com.lexiverse.service.AuthService;
import com.lexiverse.util.AuthContext;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthService authService;

    @PostMapping("/register")
    public ApiResponse<Map<String, Object>> register(@RequestBody Map<String, String> body) {
        return ApiResponse.ok(authService.register(
                body.get("username"), body.get("password"),
                body.get("nickname"), body.get("difficulty")));
    }

    @PostMapping("/login")
    public ApiResponse<Map<String, Object>> login(@RequestBody Map<String, String> body) {
        return ApiResponse.ok(authService.login(body.get("username"), body.get("password")));
    }

    @GetMapping("/me")
    public ApiResponse<Map<String, Object>> me() {
        return ApiResponse.ok(authService.me(AuthContext.currentUserId()));
    }

    @PutMapping("/difficulty")
    public ApiResponse<Void> updateDifficulty(@RequestBody Map<String, String> body) {
        authService.updateDifficulty(AuthContext.currentUserId(), body.get("difficulty"));
        return ApiResponse.ok(null);
    }
}
