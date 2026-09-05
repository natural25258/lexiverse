package com.lexiverse.entity;

import lombok.Data;
import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
public class Word {
    private Long id;
    private Long userId;
    private String text;
    private String definition;
    /** 0新词 1学习中 2待巩固 3已掌握 */
    private Integer status;
    /** manual / import / reading / explore */
    private String source;
    private Double easiness;
    private Integer intervalDays;
    private Integer reps;
    private LocalDate nextReviewDate;
    private LocalDateTime lastReviewedAt;
    private Integer deleted;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
