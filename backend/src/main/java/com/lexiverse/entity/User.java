package com.lexiverse.entity;

import lombok.Data;
import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
public class User {
    private Long id;
    private String username;
    private String passwordHash;
    private String nickname;
    /** CET4 / CET6 / KAOYAN / TOEFL */
    private String difficulty;
    private Integer dailyQuotaUsed;
    private LocalDate quotaDate;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
