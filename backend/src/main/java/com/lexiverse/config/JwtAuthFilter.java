package com.lexiverse.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.lexiverse.common.ApiResponse;
import com.lexiverse.common.ErrorCode;
import com.lexiverse.util.JwtUtil;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpMethod;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Set;

/**
 * JWT 鉴权过滤器：白名单外的 /api/** 必须携带有效 Bearer token。
 * 命中后将 userId 放入 request attribute，Controller 经 AuthContext 读取。
 */
@Component
@RequiredArgsConstructor
public class JwtAuthFilter extends OncePerRequestFilter {

    public static final String ATTR_USER_ID = "lexiverse.userId";
    private static final Set<String> WHITELIST = Set.of(
            "/api/auth/register", "/api/auth/login");

    private final JwtUtil jwtUtil;
    private final ObjectMapper objectMapper = new ObjectMapper();

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        String path = request.getRequestURI();
        // CORS 预检请求不携带凭据，直接放行（否则跨域前端全部被拦）
        if (HttpMethod.OPTIONS.matches(request.getMethod())) {
            chain.doFilter(request, response);
            return;
        }
        if (WHITELIST.contains(path) || !path.startsWith("/api/")) {
            chain.doFilter(request, response);
            return;
        }

        String auth = request.getHeader("Authorization");
        Long userId = null;
        if (auth != null && auth.startsWith("Bearer ")) {
            userId = jwtUtil.parse(auth.substring(7));
        }
        if (userId == null) {
            response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
            response.setContentType("application/json;charset=UTF-8");
            response.getWriter().write(objectMapper.writeValueAsString(
                    ApiResponse.error(ErrorCode.UNAUTHORIZED, null)));
            return;
        }
        request.setAttribute(ATTR_USER_ID, userId);
        chain.doFilter(request, response);
    }
}
