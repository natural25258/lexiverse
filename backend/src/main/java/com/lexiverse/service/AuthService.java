package com.lexiverse.service;

import com.lexiverse.common.BizException;
import com.lexiverse.common.ErrorCode;
import com.lexiverse.entity.User;
import com.lexiverse.mapper.UserMapper;
import com.lexiverse.util.JwtUtil;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
public class AuthService {

    private final UserMapper userMapper;
    private final JwtUtil jwtUtil;

    private static final BCryptPasswordEncoder ENCODER = new BCryptPasswordEncoder();
    private static final Pattern USERNAME_PATTERN =
            Pattern.compile("^[A-Za-z0-9_]{3,20}$");
    private static final Set<String> DIFFICULTIES =
            Set.of("CET4", "CET6", "KAOYAN", "TOEFL");

    @Value("${lexiverse.quota.daily:20}")
    private int dailyQuota;

    public Map<String, Object> register(String username, String password,
                                        String nickname, String difficulty) {
        if (username == null || !USERNAME_PATTERN.matcher(username).matches()) {
            throw new BizException(ErrorCode.BAD_PARAM, "用户名需为3~20位字母/数字/下划线");
        }
        if (password == null || password.length() < 6) {
            throw new BizException(ErrorCode.BAD_PARAM, "密码至少6位");
        }
        String diff = (difficulty == null || difficulty.isBlank()) ? "CET6"
                : difficulty.toUpperCase();
        if (!DIFFICULTIES.contains(diff)) {
            throw new BizException(ErrorCode.BAD_PARAM, "难度档不合法");
        }
        if (userMapper.selectByUsername(username) != null) {
            throw new BizException(ErrorCode.USERNAME_EXISTS);
        }

        User user = new User();
        user.setUsername(username);
        user.setPasswordHash(ENCODER.encode(password));
        user.setNickname((nickname == null || nickname.isBlank()) ? username : nickname);
        user.setDifficulty(diff);
        user.setQuotaDate(LocalDate.now());
        userMapper.insert(user);

        String token = jwtUtil.generate(user.getId(), user.getUsername());
        return Map.of("token", token, "userId", user.getId(),
                "nickname", user.getNickname(), "difficulty", diff);
    }

    public Map<String, Object> login(String username, String password) {
        if (username == null || password == null) {
            throw new BizException(ErrorCode.BAD_PARAM);
        }
        User user = userMapper.selectByUsername(username);
        // 统一错误：不区分"用户不存在/密码错误"，防用户名枚举
        if (user == null || !ENCODER.matches(password, user.getPasswordHash())) {
            throw new BizException(ErrorCode.BAD_CREDENTIAL);
        }
        String token = jwtUtil.generate(user.getId(), user.getUsername());
        return Map.of("token", token, "userId", user.getId(),
                "nickname", user.getNickname(), "difficulty", user.getDifficulty());
    }

    public Map<String, Object> me(Long userId) {
        User user = userMapper.selectById(userId);
        if (user == null) {
            throw new BizException(ErrorCode.UNAUTHORIZED);
        }
        boolean quotaToday = LocalDate.now().equals(user.getQuotaDate());
        int used = quotaToday ? user.getDailyQuotaUsed() : 0;
        return Map.of("userId", user.getId(), "nickname", user.getNickname(),
                "username", user.getUsername(), "difficulty", user.getDifficulty(),
                "quotaUsed", used, "quotaLimit", dailyQuota);
    }

    public void updateDifficulty(Long userId, String difficulty) {
        String diff = difficulty == null ? null : difficulty.toUpperCase();
        if (diff == null || !DIFFICULTIES.contains(diff)) {
            throw new BizException(ErrorCode.BAD_PARAM, "难度档不合法");
        }
        userMapper.updateDifficulty(userId, diff);
    }
}
