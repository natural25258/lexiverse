package com.lexiverse.entity;

import lombok.Data;
import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
public class QuizAttempt {
    private Long id;
    private Long userId;
    private Long articleId;
    /** PRACTICE / EXAM */
    private String mode;
    /** JSON: [{"questionId":1,"choice":"B","correct":true},...] */
    private String answers;
    private BigDecimal score;
    private Integer durationSeconds;
    private LocalDateTime createdAt;
}
